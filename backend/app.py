"""FashionPulse – Smart Fashion Sales Analytics (Flask API + optional frontend host).

Run locally:
    py app.py

The React development server (Vite) proxies /api requests to this Flask server.
After `npm run build` inside the frontend folder, Flask also serves the built UI
from frontend/dist so the whole app runs on http://localhost:5000.
"""

from __future__ import annotations

import io
import os
import traceback
from pathlib import Path

import pandas as pd
from flask import Flask, abort, jsonify, request, send_file, send_from_directory
from flask_cors import CORS
from openpyxl.styles import Font, PatternFill
from werkzeug.utils import secure_filename

import analytics
import database
from data_utils import DataValidationError, generate_demo_data, read_upload

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024  # allow a little overhead above the 10 MB check
CORS(app, resources={r"/api/*": {"origins": "*"}}, expose_headers=["Content-Disposition"])

# Ensure the SQLite schema exists and the demo dataset is available on first run.
database.init_db()


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------
def error_response(message: str, status: int = 400, details: list[str] | None = None):
    payload = {"error": message}
    if details:
        payload["details"] = details
    return jsonify(payload), status


def active_dataset_or_404(conn) -> dict:
    dataset = database.get_active_dataset(conn)
    if not dataset:
        raise DataValidationError("No dataset is active. Upload a sales file or load the demo dataset first.")
    return dataset


def api_dataset_payload(conn) -> dict:
    datasets = database.list_datasets(conn)
    active = database.get_active_dataset(conn)
    options = analytics.filter_options(conn, active["id"]) if active else {
        "products": [], "categories": [], "product_categories": {}, "date_min": None, "date_max": None,
    }
    return {"datasets": datasets, "active": active, "filter_options": options}


def parse_int(value, default: int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


# ---------------------------------------------------------------------------
# Error handlers
# ---------------------------------------------------------------------------
@app.errorhandler(DataValidationError)
def handle_validation_error(error: DataValidationError):
    return error_response(error.message, 400, error.details)


@app.errorhandler(413)
def handle_too_large(_error):
    return error_response("The uploaded file is too large. The maximum size is 10 MB.", 413)


@app.errorhandler(404)
def handle_not_found(_error):
    if request.path.startswith("/api/"):
        return error_response("API endpoint not found.", 404)
    return error_response("Not found.", 404)


@app.errorhandler(Exception)
def handle_unexpected_error(error: Exception):
    # Let Flask's HTTP exceptions pass through with their normal status code.
    from werkzeug.exceptions import HTTPException

    if isinstance(error, HTTPException):
        return error_response(error.description, error.code or 500)
    traceback.print_exc()
    return error_response("Something went wrong on the server. Please try again.", 500)


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health():
    with database.db_session() as conn:
        active = database.get_active_dataset(conn)
    return jsonify(
        {
            "status": "ok",
            "service": "FashionPulse API",
            "database": "SQLite",
            "active_dataset_id": active["id"] if active else None,
            "timestamp": database.utc_now(),
        }
    )


# ---------------------------------------------------------------------------
# Datasets & uploads
# ---------------------------------------------------------------------------
@app.get("/api/datasets")
def get_datasets():
    with database.db_session() as conn:
        return jsonify(api_dataset_payload(conn))


@app.post("/api/upload")
def upload_file():
    file = request.files.get("file")
    if file is None or not (file.filename or "").strip():
        return error_response("Please choose a CSV or Excel file to upload.")

    original_name = file.filename.strip()
    safe_name = secure_filename(original_name) or "uploaded_sales.csv"
    # Read + validate before touching the database, so a bad file never replaces good data.
    cleaned, warnings = read_upload(file)

    display_name = Path(original_name).stem.strip() or "Uploaded sales data"
    with database.db_session() as conn:
        dataset = database.store_dataframe(
            conn,
            cleaned,
            name=display_name[:80],
            source_filename=safe_name,
            is_demo=False,
            activate=True,
        )
        payload = api_dataset_payload(conn)

    return jsonify(
        {
            "message": f"Uploaded {dataset['row_count']:,} sales rows from {original_name}. It is now your active dataset.",
            "dataset": dataset,
            "warnings": warnings,
            **payload,
        }
    ), 201


@app.post("/api/datasets/demo")
def load_demo():
    with database.db_session() as conn:
        dataset = database.load_demo_dataset(conn)
        payload = api_dataset_payload(conn)
    return jsonify({"message": "The FashionPulse demo dataset is now active.", "dataset": dataset, **payload})


@app.post("/api/datasets/<int:dataset_id>/activate")
def activate_dataset(dataset_id: int):
    with database.db_session() as conn:
        try:
            dataset = database.activate_dataset(conn, dataset_id)
        except ValueError as exc:
            return error_response(str(exc), 404)
        payload = api_dataset_payload(conn)
    return jsonify({"message": f"'{dataset['name']}' is now the active dataset.", "dataset": dataset, **payload})


@app.delete("/api/datasets/<int:dataset_id>")
def delete_dataset(dataset_id: int):
    with database.db_session() as conn:
        try:
            database.delete_dataset(conn, dataset_id)
        except ValueError as exc:
            return error_response(str(exc), 400 if "at least one" in str(exc).lower() else 404)
        payload = api_dataset_payload(conn)
    return jsonify({"message": "Dataset deleted and the active dataset was updated.", **payload})


# ---------------------------------------------------------------------------
# Sample dataset download
# ---------------------------------------------------------------------------
@app.get("/api/sample-data")
def sample_data():
    fmt = (request.args.get("format") or "csv").lower()
    if fmt not in {"csv", "xlsx"}:
        return error_response("Sample format must be csv or xlsx.")

    df = generate_demo_data()
    if fmt == "csv":
        buffer = io.BytesIO(df.to_csv(index=False).encode("utf-8-sig"))
        mimetype = "text/csv; charset=utf-8"
        filename = "fashionpulse_sample_sales.csv"
    else:
        buffer = io.BytesIO()
        with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
            df.to_excel(writer, sheet_name="Sample Sales", index=False)
            worksheet = writer.book["Sample Sales"]
            worksheet.freeze_panes = "A2"
            header_fill = PatternFill("solid", fgColor="6D28D9")
            header_font = Font(bold=True, color="FFFFFF")
            for cell in worksheet[1]:
                cell.font = header_font
                cell.fill = header_fill
            for index, column in enumerate(df.columns, start=1):
                width = max(14, min(30, int(df[column].astype(str).str.len().max()) + 3, len(column) + 4))
                worksheet.column_dimensions[worksheet.cell(row=1, column=index).column_letter].width = width
        buffer.seek(0)
        mimetype = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        filename = "fashionpulse_sample_sales.xlsx"

    return send_file(buffer, mimetype=mimetype, as_attachment=True, download_name=filename)


# ---------------------------------------------------------------------------
# Analytics endpoints
# ---------------------------------------------------------------------------
@app.get("/api/dashboard")
def dashboard():
    filters = analytics.extract_filters(request.args)
    with database.db_session() as conn:
        dataset = active_dataset_or_404(conn)
        data = analytics.get_dashboard(conn, dataset["id"], filters)
    return jsonify(data)


@app.get("/api/products")
def products():
    filters = analytics.extract_filters(request.args)
    search = request.args.get("search", "")
    sort = request.args.get("sort", "revenue")
    order = request.args.get("order", "desc")
    page = parse_int(request.args.get("page"), 1)
    per_page = parse_int(request.args.get("per_page"), 8)
    status = request.args.get("status", "")
    with database.db_session() as conn:
        dataset = active_dataset_or_404(conn)
        data = analytics.get_products(
            conn,
            dataset["id"],
            filters,
            search=search,
            sort=sort,
            order=order,
            page=page,
            per_page=per_page,
            status=status,
        )
    return jsonify({**data, "dataset": dataset})


@app.get("/api/forecast")
def forecast():
    filters = analytics.extract_filters(request.args)
    with database.db_session() as conn:
        dataset = active_dataset_or_404(conn)
        data = analytics.get_forecast(conn, dataset["id"], filters)
    return jsonify({**data, "dataset": dataset})


@app.get("/api/insights")
def insights():
    filters = analytics.extract_filters(request.args)
    with database.db_session() as conn:
        dataset = active_dataset_or_404(conn)
        data = analytics.get_insights(conn, dataset["id"], filters)
    return jsonify({**data, "dataset": dataset})


# ---------------------------------------------------------------------------
# Reports
# ---------------------------------------------------------------------------
@app.get("/api/reports")
def reports():
    report_type = (request.args.get("type") or "full").lower()
    fmt = (request.args.get("format") or "xlsx").lower()
    filters = analytics.extract_filters(request.args)
    with database.db_session() as conn:
        dataset = active_dataset_or_404(conn)
        content, filename, row_count = analytics.build_report(conn, dataset["id"], filters, report_type, fmt)
        database.log_report(
            conn,
            report_type=report_type,
            fmt=fmt,
            filename=filename,
            filters=filters,
            row_count=row_count,
        )
    mimetype = (
        "text/csv; charset=utf-8"
        if fmt == "csv"
        else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    return send_file(io.BytesIO(content), mimetype=mimetype, as_attachment=True, download_name=filename)


@app.get("/api/reports/history")
def report_history():
    with database.db_session() as conn:
        history = database.report_history(conn, limit=parse_int(request.args.get("limit"), 20))
    return jsonify({"history": history})


# ---------------------------------------------------------------------------
# Serve the React production build (when `frontend/dist` exists)
# ---------------------------------------------------------------------------
@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_frontend(path: str):
    if path.startswith("api/"):
        abort(404)
    if not FRONTEND_DIST.exists():
        return jsonify(
            {
                "message": "FashionPulse API is running. Start the React app with `npm run dev` in the frontend folder, or build it with `npm run build`.",
                "health": "/api/health",
            }
        )
    target = FRONTEND_DIST / path
    if path and target.is_file():
        return send_from_directory(FRONTEND_DIST, path)
    return send_from_directory(FRONTEND_DIST, "index.html")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    print("")
    print("  FashionPulse API — http://localhost:%s" % port)
    print("  Health check      — http://localhost:%s/api/health" % port)
    print("")
    app.run(host="127.0.0.1", port=port, debug=debug, use_reloader=False)

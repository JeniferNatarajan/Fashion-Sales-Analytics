"""Data helpers for FashionPulse.

This module is responsible for:
1. Generating the realistic demo / sample sales dataset.
2. Reading CSV and Excel uploads.
3. Validating and cleaning uploaded rows before they are stored in SQLite.
"""

from __future__ import annotations

import io
import math
import random
from datetime import date, timedelta

import numpy as np
import pandas as pd

REQUIRED_COLUMNS = [
    "Date",
    "Product Name",
    "Category",
    "Quantity",
    "Selling Price",
    "Cost Price",
    "Order ID",
]

MAX_UPLOAD_ROWS = 50_000
MAX_FILE_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_EXTENSIONS = {".csv", ".xlsx", ".xls"}


class DataValidationError(Exception):
    """Raised when an uploaded file cannot be accepted.

    `message` is a short, friendly summary. `details` contains row-level
    explanations that are shown in the UI so the user knows exactly what to fix.
    """

    def __init__(self, message: str, details: list[str] | None = None):
        super().__init__(message)
        self.message = message
        self.details = details or []


# ---------------------------------------------------------------------------
# Demo dataset
# ---------------------------------------------------------------------------
# Each product has a fixed selling price, cost price, popularity weight and a
# monthly seasonality multiplier. Two products are intentionally priced below
# cost so the "loss-making products" feature has something real to detect.
DEMO_PRODUCTS = [
    {
        "name": "Everyday Cotton Tee", "category": "Tops", "sell": 24.99, "cost": 11.20, "weight": 1.00,
        "season": [0.85, 0.88, 0.95, 1.05, 1.18, 1.20, 1.16, 1.10, 0.98, 0.92, 0.86, 0.90],
    },
    {
        "name": "Oversized Hoodie", "category": "Tops", "sell": 54.99, "cost": 28.50, "weight": 0.64,
        "season": [1.25, 1.18, 1.02, 0.82, 0.68, 0.60, 0.62, 0.75, 1.00, 1.20, 1.38, 1.45],
    },
    {
        "name": "Cropped Cardigan", "category": "Tops", "sell": 49.99, "cost": 27.00, "weight": 0.46,
        "season": [1.05, 1.10, 1.15, 1.00, 0.85, 0.78, 0.80, 0.90, 1.05, 1.15, 1.10, 1.05],
    },
    {
        "name": "Silk Blend Camisole", "category": "Tops", "sell": 39.99, "cost": 22.00, "weight": 0.38,
        "season": [0.65, 0.70, 0.85, 1.05, 1.25, 1.35, 1.38, 1.25, 1.00, 0.80, 0.68, 0.65],
    },
    {
        "name": "High-Rise Wide Leg Jeans", "category": "Bottoms", "sell": 69.99, "cost": 33.50, "weight": 0.86,
        "season": [0.95, 0.96, 1.02, 1.05, 1.08, 1.05, 1.02, 1.00, 1.02, 1.06, 1.10, 1.08],
    },
    {
        "name": "Tailored Linen Trousers", "category": "Bottoms", "sell": 64.99, "cost": 36.00, "weight": 0.48,
        "season": [0.70, 0.75, 0.90, 1.10, 1.28, 1.35, 1.32, 1.20, 1.00, 0.82, 0.70, 0.68],
    },
    {
        "name": "Pleated Mini Skirt", "category": "Bottoms", "sell": 49.99, "cost": 24.50, "weight": 0.44,
        "season": [0.72, 0.78, 0.95, 1.15, 1.30, 1.32, 1.28, 1.18, 1.00, 0.85, 0.72, 0.70],
    },
    {
        "name": "Ribbed Midi Dress", "category": "Dresses", "sell": 78.99, "cost": 37.50, "weight": 0.60,
        "season": [0.82, 0.88, 1.02, 1.18, 1.30, 1.32, 1.28, 1.18, 1.02, 0.90, 0.82, 0.88],
    },
    {
        "name": "Floral Wrap Dress", "category": "Dresses", "sell": 89.99, "cost": 56.00, "weight": 0.34,
        "season": [0.70, 0.76, 0.95, 1.20, 1.40, 1.45, 1.38, 1.22, 1.00, 0.82, 0.70, 0.72],
    },
    {
        "name": "Classic Denim Jacket", "category": "Outerwear", "sell": 84.99, "cost": 92.00, "weight": 0.28,
        "season": [0.95, 1.00, 1.15, 1.20, 1.05, 0.88, 0.82, 0.92, 1.10, 1.18, 1.08, 0.98],
    },
    {
        "name": "Tailored Blazer", "category": "Outerwear", "sell": 119.99, "cost": 68.00, "weight": 0.30,
        "season": [1.10, 1.08, 1.05, 0.95, 0.82, 0.75, 0.78, 0.90, 1.08, 1.22, 1.28, 1.22],
    },
    {
        "name": "Leather Chelsea Boots", "category": "Footwear", "sell": 129.99, "cost": 81.00, "weight": 0.37,
        "season": [1.30, 1.20, 1.02, 0.82, 0.68, 0.60, 0.62, 0.78, 1.05, 1.28, 1.42, 1.48],
    },
    {
        "name": "Canvas Weekend Tote", "category": "Accessories", "sell": 44.99, "cost": 21.50, "weight": 0.50,
        "season": [0.78, 0.82, 0.92, 1.05, 1.20, 1.28, 1.30, 1.20, 1.00, 0.88, 0.80, 0.82],
    },
    {
        "name": "Wool Blend Scarf", "category": "Accessories", "sell": 29.99, "cost": 34.50, "weight": 0.16,
        "season": [1.35, 1.25, 0.90, 0.60, 0.42, 0.35, 0.35, 0.50, 0.85, 1.20, 1.50, 1.60],
    },
]

MONTH_FACTORS = [0.86, 0.88, 0.94, 1.00, 1.06, 1.08, 1.04, 1.00, 1.02, 1.08, 1.20, 1.28]


def generate_demo_data() -> pd.DataFrame:
    """Create a deterministic 12-month fashion sales dataset.

    The data includes weekday/weekend effects, monthly seasonality, a gentle
    growth trend and multi-item orders so every analytics feature has realistic
    patterns to work with. The same function powers the downloadable sample file.
    """

    rng = random.Random(2026)
    rows: list[dict] = []
    order_number = 0
    current = date(2026, 1, 3)
    end = date(2026, 12, 28)

    while current <= end:
        month_index = current.month - 1
        is_weekend = current.weekday() >= 5
        baseline = 1.9 * MONTH_FACTORS[month_index]
        baseline += 0.45 if is_weekend else 0.0
        baseline += 0.03 * month_index  # gentle growth through the year
        orders_today = max(0, int(round(rng.gauss(baseline, 0.8))))

        for _ in range(orders_today):
            order_number += 1
            order_id = f"FP-2026-{order_number:05d}"
            item_count = rng.choices([1, 2, 3], weights=[0.48, 0.36, 0.16], k=1)[0]

            weights = [p["weight"] * p["season"][month_index] for p in DEMO_PRODUCTS]
            chosen: list[dict] = []
            available = list(range(len(DEMO_PRODUCTS)))
            for _ in range(min(item_count, len(available))):
                pick = rng.choices(available, weights=[weights[i] for i in available], k=1)[0]
                chosen.append(DEMO_PRODUCTS[pick])
                available.remove(pick)

            for product in chosen:
                # Cheaper items such as tees and totes sell in slightly larger quantities.
                cheap_bonus = 0.08 if product["sell"] < 50 else 0.0
                quantity = rng.choices(
                    [1, 2, 3],
                    weights=[0.68 - cheap_bonus, 0.25 + cheap_bonus * 0.7, 0.07 + cheap_bonus * 0.3],
                    k=1,
                )[0]
                rows.append(
                    {
                        "Date": current.isoformat(),
                        "Product Name": product["name"],
                        "Category": product["category"],
                        "Quantity": quantity,
                        "Selling Price": round(product["sell"], 2),
                        "Cost Price": round(product["cost"], 2),
                        "Order ID": order_id,
                    }
                )

        current += timedelta(days=1)

    df = pd.DataFrame(rows, columns=REQUIRED_COLUMNS)
    return df


# ---------------------------------------------------------------------------
# Upload parsing & validation
# ---------------------------------------------------------------------------
def _row_label(row_number: int) -> str:
    return f"Row {row_number}"


def _format_examples(items: list[str], limit: int = 6) -> list[str]:
    if len(items) <= limit:
        return items
    remaining = len(items) - limit
    return items[:limit] + [f"...and {remaining} more row(s) with the same issue."]


def read_upload(file_storage) -> tuple[pd.DataFrame, list[str]]:
    """Read an uploaded CSV/XLSX/XLS file, validate it and return a clean DataFrame.

    Raises DataValidationError with friendly messages when anything is wrong.
    """

    filename = (file_storage.filename or "").strip()
    extension = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension not in ALLOWED_EXTENSIONS:
        raise DataValidationError(
            "Unsupported file type. Please upload a .csv, .xlsx or .xls file.",
            [f"Received file: {filename or 'unnamed file'}"],
        )

    raw = file_storage.read()
    if not raw:
        raise DataValidationError("The uploaded file is empty. Please choose a file that contains sales rows.")
    if len(raw) > MAX_FILE_BYTES:
        raise DataValidationError("The file is larger than the 10 MB limit. Please split it into smaller files.")

    try:
        if extension == ".csv":
            try:
                df = pd.read_csv(io.BytesIO(raw), encoding="utf-8-sig")
            except UnicodeDecodeError:
                df = pd.read_csv(io.BytesIO(raw), encoding="latin-1")
        elif extension == ".xlsx":
            df = pd.read_excel(io.BytesIO(raw), engine="openpyxl")
        else:
            df = pd.read_excel(io.BytesIO(raw), engine="xlrd")
    except Exception as exc:  # noqa: BLE001 - convert parser errors into friendly feedback
        raise DataValidationError(
            "We couldn't read this file. Please make sure it is a valid, uncorrupted CSV or Excel workbook.",
            [str(exc)],
        ) from exc

    return clean_dataframe(df)


def clean_dataframe(df: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    """Validate columns and values, returning a clean DataFrame and warnings."""

    if df is None or len(df.columns) == 0:
        raise DataValidationError("The file has no columns. Please use the FashionPulse template columns.")

    # Map case-insensitive / whitespace-padded headers to the required names.
    lookup = {str(col).strip().lower(): col for col in df.columns}
    missing = [col for col in REQUIRED_COLUMNS if col.lower() not in lookup]
    if missing:
        raise DataValidationError(
            "Some required columns are missing from your file.",
            [f"Missing column: {col}" for col in missing]
            + [f"Required columns: {', '.join(REQUIRED_COLUMNS)}"],
        )

    extra = [str(col) for col in df.columns if str(col).strip().lower() not in {c.lower() for c in REQUIRED_COLUMNS}]
    selected = pd.DataFrame({col: df[lookup[col.lower()]] for col in REQUIRED_COLUMNS})

    # Keep original spreadsheet row numbers (header is row 1) for clear errors.
    selected["_row"] = range(2, len(selected) + 2)
    for col in ["Product Name", "Category", "Order ID"]:
        selected[col] = selected[col].astype("string").fillna("").str.strip()
    selected = selected[
        ~(
            selected["Product Name"].eq("")
            & selected["Category"].eq("")
            & selected["Order ID"].eq("")
            & selected["Date"].isna()
            & selected["Quantity"].isna()
            & selected["Selling Price"].isna()
            & selected["Cost Price"].isna()
        )
    ].copy()

    if selected.empty:
        raise DataValidationError("The file contains headers but no sales rows. Add at least one row and try again.")
    if len(selected) > MAX_UPLOAD_ROWS:
        raise DataValidationError(f"The file has {len(selected):,} rows, which is above the {MAX_UPLOAD_ROWS:,}-row limit.")

    errors: list[str] = []

    # Text columns
    for col in ["Product Name", "Category", "Order ID"]:
        blank = selected[col].eq("")
        for row in selected.loc[blank, "_row"].tolist():
            errors.append(f"{_row_label(int(row))}: {col} is empty.")

    # Date column
    try:
        parsed_dates = pd.to_datetime(selected["Date"], errors="coerce", format="mixed")
    except TypeError:
        parsed_dates = pd.to_datetime(selected["Date"], errors="coerce")
    invalid_dates = parsed_dates.isna()
    for row, value in zip(selected.loc[invalid_dates, "_row"].tolist(), selected.loc[invalid_dates, "Date"].tolist()):
        errors.append(f"{_row_label(int(row))}: '{value}' is not a valid date.")
    if not invalid_dates.any():
        out_of_range = (parsed_dates.dt.year < 2000) | (parsed_dates.dt.year > 2100)
        for row in selected.loc[out_of_range, "_row"].tolist():
            errors.append(f"{_row_label(int(row))}: date must be between 2000 and 2100.")

    # Quantity
    quantity = pd.to_numeric(selected["Quantity"], errors="coerce")
    invalid_qty = quantity.isna() | ~np.isfinite(quantity) | (quantity <= 0) | ((quantity % 1) != 0)
    for row, value in zip(selected.loc[invalid_qty, "_row"].tolist(), selected.loc[invalid_qty, "Quantity"].tolist()):
        errors.append(f"{_row_label(int(row))}: quantity '{value}' must be a whole number greater than 0.")

    # Prices
    numeric_prices: dict[str, pd.Series] = {}
    for col in ["Selling Price", "Cost Price"]:
        values = pd.to_numeric(selected[col], errors="coerce")
        invalid = values.isna() | ~np.isfinite(values) | (values < 0)
        for row, value in zip(selected.loc[invalid, "_row"].tolist(), selected.loc[invalid, col].tolist()):
            errors.append(f"{_row_label(int(row))}: {col} '{value}' must be a number of 0 or more.")
        numeric_prices[col] = values

    if errors:
        # Report problems in spreadsheet order so the user can fix rows top to bottom.
        errors.sort(key=lambda item: int(item.split(":", 1)[0].split()[1]))
        raise DataValidationError(
            f"We found {len(errors)} problem(s) in your file. Fix them and upload again.",
            _format_examples(errors),
        )

    cleaned = pd.DataFrame(
        {
            "Date": parsed_dates.dt.strftime("%Y-%m-%d"),
            "Product Name": selected["Product Name"].astype(str).str.replace(r"\s+", " ", regex=True),
            "Category": selected["Category"].astype(str).str.replace(r"\s+", " ", regex=True),
            "Quantity": quantity.astype(int),
            "Selling Price": numeric_prices["Selling Price"].astype(float).round(2),
            "Cost Price": numeric_prices["Cost Price"].astype(float).round(2),
            "Order ID": selected["Order ID"].astype(str),
        }
    ).reset_index(drop=True)

    warnings: list[str] = []
    if extra:
        preview = ", ".join(extra[:5])
        warnings.append(f"Extra column(s) ignored: {preview}{'...' if len(extra) > 5 else ''}.")
    duplicates = int(cleaned.duplicated().sum())
    if duplicates:
        warnings.append(f"{duplicates} duplicate row(s) were kept and treated as separate sales lines.")

    return cleaned, warnings

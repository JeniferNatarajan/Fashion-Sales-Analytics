"""SQLite storage for FashionPulse.

The database keeps three things:
- `datasets`: one row for every uploaded file (or demo dataset).
- `sales`: cleaned sales line items belonging to a dataset.
- `reports`: a lightweight history of generated report downloads.
"""

from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from data_utils import REQUIRED_COLUMNS, generate_demo_data

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "data" / "fashionpulse.db"
DB_PATH = Path(os.environ.get("FASHIONPULSE_DB", str(DEFAULT_DB_PATH)))

SCHEMA = """
CREATE TABLE IF NOT EXISTS datasets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    source_filename TEXT,
    uploaded_at TEXT NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    date_min TEXT,
    date_max TEXT,
    is_active INTEGER NOT NULL DEFAULT 0,
    is_demo INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dataset_id INTEGER NOT NULL,
    sale_date TEXT NOT NULL,
    product_name TEXT NOT NULL,
    category TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    selling_price REAL NOT NULL,
    cost_price REAL NOT NULL,
    order_id TEXT NOT NULL,
    FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_type TEXT NOT NULL,
    format TEXT NOT NULL,
    filename TEXT NOT NULL,
    filters_json TEXT,
    row_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sales_dataset ON sales(dataset_id);
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(sale_date);
CREATE INDEX IF NOT EXISTS idx_sales_product ON sales(product_name);
CREATE INDEX IF NOT EXISTS idx_sales_category ON sales(category);
CREATE INDEX IF NOT EXISTS idx_sales_order ON sales(order_id);
"""


def utc_now() -> str:
    """Return an ISO-8601 UTC timestamp."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def get_connection() -> sqlite3.Connection:
    """Open a SQLite connection with row access by column name."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def db_session():
    """Yield a connection, commit on success and roll back on error."""
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Create tables if needed and load the demo dataset on first run."""
    with db_session() as conn:
        conn.executescript(SCHEMA)
        count = conn.execute("SELECT COUNT(*) AS count FROM datasets").fetchone()["count"]
        if count == 0:
            df = generate_demo_data()
            store_dataframe(
                conn,
                df,
                name="FashionPulse Demo Dataset",
                source_filename="fashionpulse_demo_data.csv",
                is_demo=True,
                activate=True,
            )


# ---------------------------------------------------------------------------
# Dataset helpers
# ---------------------------------------------------------------------------
def serialize_dataset(row: sqlite3.Row | dict | None) -> dict | None:
    if row is None:
        return None
    data = dict(row)
    data["is_active"] = bool(data.get("is_active"))
    data["is_demo"] = bool(data.get("is_demo"))
    return data


def list_datasets(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        "SELECT * FROM datasets ORDER BY is_active DESC, uploaded_at DESC, id DESC"
    ).fetchall()
    return [serialize_dataset(row) for row in rows]


def get_dataset(conn: sqlite3.Connection, dataset_id: int) -> dict | None:
    row = conn.execute("SELECT * FROM datasets WHERE id = ?", (dataset_id,)).fetchone()
    return serialize_dataset(row)


def get_active_dataset(conn: sqlite3.Connection) -> dict | None:
    row = conn.execute(
        "SELECT * FROM datasets WHERE is_active = 1 ORDER BY uploaded_at DESC, id DESC LIMIT 1"
    ).fetchone()
    return serialize_dataset(row)


def _set_active(conn: sqlite3.Connection, dataset_id: int) -> None:
    conn.execute("UPDATE datasets SET is_active = 0")
    conn.execute("UPDATE datasets SET is_active = 1 WHERE id = ?", (dataset_id,))


def activate_dataset(conn: sqlite3.Connection, dataset_id: int) -> dict:
    dataset = get_dataset(conn, dataset_id)
    if not dataset:
        raise ValueError("Dataset not found.")
    _set_active(conn, dataset_id)
    conn.commit()
    return get_dataset(conn, dataset_id)


def delete_dataset(conn: sqlite3.Connection, dataset_id: int) -> dict | None:
    dataset = get_dataset(conn, dataset_id)
    if not dataset:
        raise ValueError("Dataset not found.")
    total = conn.execute("SELECT COUNT(*) AS count FROM datasets").fetchone()["count"]
    if total <= 1:
        raise ValueError("Keep at least one dataset so the dashboard always has data to show.")
    was_active = dataset["is_active"]
    conn.execute("DELETE FROM datasets WHERE id = ?", (dataset_id,))
    if was_active:
        remaining = conn.execute(
            "SELECT id FROM datasets ORDER BY uploaded_at DESC, id DESC LIMIT 1"
        ).fetchone()
        if remaining:
            _set_active(conn, remaining["id"])
    conn.commit()
    return get_active_dataset(conn)


def store_dataframe(
    conn: sqlite3.Connection,
    df: pd.DataFrame,
    *,
    name: str,
    source_filename: str,
    is_demo: bool = False,
    activate: bool = True,
) -> dict:
    """Save a cleaned sales DataFrame as a new dataset."""

    if df is None or df.empty:
        raise ValueError("Cannot save an empty dataset.")

    missing = [col for col in REQUIRED_COLUMNS if col not in df.columns]
    if missing:
        raise ValueError(f"Dataset is missing columns: {', '.join(missing)}")

    date_min = str(df["Date"].min())
    date_max = str(df["Date"].max())
    row_count = int(len(df))

    if activate:
        conn.execute("UPDATE datasets SET is_active = 0")
    cursor = conn.execute(
        """
        INSERT INTO datasets
            (name, source_filename, uploaded_at, row_count, date_min, date_max, is_active, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            name,
            source_filename,
            utc_now(),
            row_count,
            date_min,
            date_max,
            1 if activate else 0,
            int(bool(is_demo)),
        ),
    )
    dataset_id = int(cursor.lastrowid)

    rows = [
        (
            dataset_id,
            str(r[0]),
            str(r[1]),
            str(r[2]),
            int(r[3]),
            float(r[4]),
            float(r[5]),
            str(r[6]),
        )
        for r in df[REQUIRED_COLUMNS].itertuples(index=False, name=None)
    ]

    conn.executemany(
        """
        INSERT INTO sales
            (dataset_id, sale_date, product_name, category, quantity, selling_price, cost_price, order_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        rows,
    )
    conn.commit()
    return get_dataset(conn, dataset_id)


def load_demo_dataset(conn: sqlite3.Connection) -> dict:
    """Activate the newest demo dataset, creating one if it does not exist."""

    existing = conn.execute(
        "SELECT id FROM datasets WHERE is_demo = 1 ORDER BY uploaded_at DESC, id DESC LIMIT 1"
    ).fetchone()
    if existing:
        return activate_dataset(conn, int(existing["id"]))
    df = generate_demo_data()
    return store_dataframe(
        conn,
        df,
        name="FashionPulse Demo Dataset",
        source_filename="fashionpulse_demo_data.csv",
        is_demo=True,
        activate=True,
    )


# ---------------------------------------------------------------------------
# Report history helpers
# ---------------------------------------------------------------------------
def log_report(
    conn: sqlite3.Connection,
    *,
    report_type: str,
    fmt: str,
    filename: str,
    filters: dict,
    row_count: int,
) -> None:
    conn.execute(
        """
        INSERT INTO reports (report_type, format, filename, filters_json, row_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (report_type, fmt, filename, json.dumps(filters), int(row_count), utc_now()),
    )
    conn.commit()


def report_history(conn: sqlite3.Connection, limit: int = 20) -> list[dict]:
    rows = conn.execute(
        "SELECT * FROM reports ORDER BY created_at DESC, id DESC LIMIT ?", (limit,)
    ).fetchall()
    history = []
    for row in rows:
        item = dict(row)
        try:
            item["filters"] = json.loads(item.pop("filters_json") or "{}")
        except json.JSONDecodeError:
            item["filters"] = {}
        history.append(item)
    return history

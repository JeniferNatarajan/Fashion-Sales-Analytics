"""Analytics engine for FashionPulse.

All figures are calculated from the rows stored in SQLite by Pandas. Nothing in
this module returns hard-coded sales numbers — the demo data is simply the
default dataset stored on first run.
"""

from __future__ import annotations

import io
import math
from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
from openpyxl.styles import Alignment, Font, PatternFill

from data_utils import DataValidationError
from database import get_dataset, utc_now

SALES_COLUMNS = ["Date", "Product Name", "Category", "Quantity", "Selling Price", "Cost Price", "Order ID"]
PRODUCT_SORT_COLUMNS = {
    "product_name": "product_name",
    "category": "category",
    "units_sold": "units_sold",
    "orders": "orders",
    "revenue": "revenue",
    "cost": "cost",
    "profit": "profit",
    "margin_pct": "margin_pct",
    "share_pct": "share_pct",
    "avg_selling_price": "avg_selling_price",
}
REPORT_TYPES = {"summary", "monthly", "products", "forecast", "stock", "insights", "full"}


# ---------------------------------------------------------------------------
# Generic helpers
# ---------------------------------------------------------------------------
def json_safe(value: Any) -> Any:
    """Convert NumPy / Pandas values into JSON-friendly Python values."""
    if isinstance(value, dict):
        return {str(k): json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_safe(v) for v in value]
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        number = float(value)
        return None if not math.isfinite(number) else number
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, float):
        return None if not math.isfinite(value) else value
    if value is None or value is pd.NaT:
        return None
    if isinstance(value, (pd.Timestamp, datetime)):
        return value.isoformat()
    return value


def records(df: pd.DataFrame) -> list[dict]:
    """Convert a DataFrame into a list of JSON-safe dictionaries."""
    if df is None or df.empty:
        return []
    return json_safe(df.to_dict(orient="records"))


def safe_div(numerator: float, denominator: float) -> float:
    if denominator in (0, 0.0) or denominator is None:
        return 0.0
    return float(numerator) / float(denominator)


def round_columns(df: pd.DataFrame, columns: list[str], decimals: int = 2) -> pd.DataFrame:
    for col in columns:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0).astype(float).round(decimals)
    return df


def month_label(month_key: str) -> str:
    return pd.Period(month_key, freq="M").strftime("%b %Y")


def extract_filters(args) -> dict:
    """Read the four supported filters from Flask's request.args."""
    return {
        "start_date": (args.get("start_date") or "").strip(),
        "end_date": (args.get("end_date") or "").strip(),
        "product": (args.get("product") or "").strip(),
        "category": (args.get("category") or "").strip(),
    }


def _validate_filters(filters: dict) -> dict:
    cleaned = {key: (filters.get(key) or "").strip() for key in ("start_date", "end_date", "product", "category")}
    for key, label in (("start_date", "start date"), ("end_date", "end date")):
        if cleaned[key]:
            try:
                pd.Timestamp(cleaned[key])
            except Exception as exc:  # noqa: BLE001
                raise DataValidationError(f"Invalid {label}. Use the date picker or YYYY-MM-DD format.") from exc
    if cleaned["start_date"] and cleaned["end_date"] and cleaned["start_date"] > cleaned["end_date"]:
        raise DataValidationError("The start date must be on or before the end date.")
    return cleaned


# ---------------------------------------------------------------------------
# Loading and aggregating
# ---------------------------------------------------------------------------
def load_sales(conn, dataset_id: int, filters: dict | None = None) -> pd.DataFrame:
    """Load filtered sales rows into a Pandas DataFrame with derived columns."""
    filters = _validate_filters(filters or {})
    sql = """
        SELECT sale_date, product_name, category, quantity, selling_price, cost_price, order_id
          FROM sales
         WHERE dataset_id = ?
    """
    params: list[Any] = [dataset_id]
    if filters["start_date"]:
        sql += " AND sale_date >= ?"
        params.append(filters["start_date"])
    if filters["end_date"]:
        sql += " AND sale_date <= ?"
        params.append(filters["end_date"])
    if filters["product"]:
        sql += " AND product_name = ?"
        params.append(filters["product"])
    if filters["category"]:
        sql += " AND category = ?"
        params.append(filters["category"])
    sql += " ORDER BY sale_date, id"

    df = pd.read_sql_query(sql, conn, params=params)
    if df.empty:
        return pd.DataFrame(
            columns=[
                "Date", "Product Name", "Category", "Quantity", "Selling Price",
                "Cost Price", "Order ID", "Revenue", "Cost", "Profit", "Month",
            ]
        )

    df = df.rename(
        columns={
            "sale_date": "Date",
            "product_name": "Product Name",
            "category": "Category",
            "quantity": "Quantity",
            "selling_price": "Selling Price",
            "cost_price": "Cost Price",
            "order_id": "Order ID",
        }
    )
    df["Date"] = pd.to_datetime(df["Date"])
    for col in ("Quantity", "Selling Price", "Cost Price"):
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)
    df["Revenue"] = (df["Quantity"] * df["Selling Price"]).astype(float)
    df["Cost"] = (df["Quantity"] * df["Cost Price"]).astype(float)
    df["Profit"] = (df["Revenue"] - df["Cost"]).astype(float)
    df["Month"] = df["Date"].dt.strftime("%Y-%m")
    return df[SALES_COLUMNS + ["Revenue", "Cost", "Profit", "Month"]]


def filter_options(conn, dataset_id: int) -> dict:
    """Distinct products, categories and date bounds for the filter bar."""
    products = [row["product_name"] for row in conn.execute(
        "SELECT DISTINCT product_name FROM sales WHERE dataset_id = ? ORDER BY product_name COLLATE NOCASE",
        (dataset_id,),
    ).fetchall()]
    categories = [row["category"] for row in conn.execute(
        "SELECT DISTINCT category FROM sales WHERE dataset_id = ? ORDER BY category COLLATE NOCASE",
        (dataset_id,),
    ).fetchall()]
    product_categories = {
        row["product_name"]: row["category"]
        for row in conn.execute(
            "SELECT product_name, MIN(category) AS category FROM sales WHERE dataset_id = ? GROUP BY product_name",
            (dataset_id,),
        ).fetchall()
    }
    bounds = conn.execute(
        "SELECT MIN(sale_date) AS date_min, MAX(sale_date) AS date_max FROM sales WHERE dataset_id = ?",
        (dataset_id,),
    ).fetchone()
    return {
        "products": products,
        "categories": categories,
        "product_categories": product_categories,
        "date_min": bounds["date_min"] if bounds else None,
        "date_max": bounds["date_max"] if bounds else None,
    }


def continuous_months(df: pd.DataFrame) -> list[str]:
    if df.empty:
        return []
    months = sorted(df["Month"].dropna().unique().tolist())
    if not months:
        return []
    periods = pd.period_range(start=months[0], end=months[-1], freq="M")
    return [str(period) for period in periods]


def monthly_frame(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty:
        return pd.DataFrame(columns=["month", "label", "revenue", "profit", "cost", "orders", "units", "margin_pct"])
    grouped = (
        df.groupby("Month", as_index=False)
        .agg(
            revenue=("Revenue", "sum"),
            profit=("Profit", "sum"),
            cost=("Cost", "sum"),
            units=("Quantity", "sum"),
            orders=("Order ID", "nunique"),
        )
        .rename(columns={"Month": "month"})
    )
    all_months = pd.DataFrame({"month": continuous_months(df)})
    grouped = all_months.merge(grouped, on="month", how="left").fillna(
        {"revenue": 0, "profit": 0, "cost": 0, "units": 0, "orders": 0}
    )
    grouped = grouped.sort_values("month").reset_index(drop=True)
    grouped["orders"] = grouped["orders"].round().astype(int)
    grouped["units"] = grouped["units"].round().astype(int)
    grouped["label"] = grouped["month"].map(month_label)
    grouped["margin_pct"] = [
        safe_div(profit, revenue) * 100 for profit, revenue in zip(grouped["profit"], grouped["revenue"])
    ]
    grouped["orders"] = grouped["orders"].astype(int)
    return round_columns(grouped, ["revenue", "profit", "cost", "margin_pct"])


def category_frame(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty:
        return pd.DataFrame(columns=["category", "revenue", "profit", "cost", "units", "orders", "share_pct", "margin_pct"])
    total_revenue = float(df["Revenue"].sum())
    grouped = (
        df.groupby("Category", as_index=False)
        .agg(
            revenue=("Revenue", "sum"),
            profit=("Profit", "sum"),
            cost=("Cost", "sum"),
            units=("Quantity", "sum"),
            orders=("Order ID", "nunique"),
        )
        .rename(columns={"Category": "category"})
    )
    grouped["share_pct"] = grouped["revenue"].map(lambda value: safe_div(value, total_revenue) * 100)
    grouped["margin_pct"] = [
        safe_div(profit, revenue) * 100 for profit, revenue in zip(grouped["profit"], grouped["revenue"])
    ]
    grouped = grouped.sort_values(["revenue", "category"], ascending=[False, True]).reset_index(drop=True)
    return round_columns(grouped, ["revenue", "profit", "cost", "share_pct", "margin_pct"])


def product_frame(df: pd.DataFrame) -> pd.DataFrame:
    columns = [
        "product_name", "category", "units_sold", "orders", "revenue", "cost", "profit",
        "margin_pct", "avg_selling_price", "avg_cost_price", "share_pct", "status",
    ]
    if df.empty:
        return pd.DataFrame(columns=columns)
    total_revenue = float(df["Revenue"].sum())
    grouped = (
        df.groupby(["Product Name", "Category"], as_index=False)
        .agg(
            units_sold=("Quantity", "sum"),
            orders=("Order ID", "nunique"),
            revenue=("Revenue", "sum"),
            cost=("Cost", "sum"),
            profit=("Profit", "sum"),
        )
        .rename(columns={"Product Name": "product_name", "Category": "category"})
    )
    grouped["margin_pct"] = [
        safe_div(profit, revenue) * 100 for profit, revenue in zip(grouped["profit"], grouped["revenue"])
    ]
    grouped["avg_selling_price"] = [safe_div(rev, units) for rev, units in zip(grouped["revenue"], grouped["units_sold"])]
    grouped["avg_cost_price"] = [safe_div(cost, units) for cost, units in zip(grouped["cost"], grouped["units_sold"])]
    grouped["share_pct"] = grouped["revenue"].map(lambda value: safe_div(value, total_revenue) * 100)
    grouped["status"] = np.where(
        grouped["profit"] < 0,
        "Loss-making",
        np.where(grouped["margin_pct"] < 25, "Low margin", "Healthy"),
    )
    grouped["orders"] = grouped["orders"].astype(int)
    grouped["units_sold"] = grouped["units_sold"].astype(int)
    grouped = grouped.sort_values(["units_sold", "revenue"], ascending=[False, False]).reset_index(drop=True)
    grouped = round_columns(
        grouped,
        ["revenue", "cost", "profit", "margin_pct", "avg_selling_price", "avg_cost_price", "share_pct"],
    )
    return grouped[columns]


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------
def get_dashboard(conn, dataset_id: int, filters: dict) -> dict:
    filters = _validate_filters(filters)
    dataset = get_dataset(conn, dataset_id)
    df = load_sales(conn, dataset_id, filters)

    empty_kpis = {
        "total_revenue": 0, "total_profit": 0, "total_cost": 0, "total_orders": 0,
        "total_units": 0, "avg_order_value": 0, "profit_margin": 0,
        "loss_making_products": 0, "top_category": None, "best_month": None,
        "revenue_growth_pct": None, "profit_growth_pct": None,
        "orders_growth_pct": None, "margin_change_pts": None,
    }
    empty_insights = {"total_insights": 0, "high_priority": 0, "stock_items": 0}
    if df.empty:
        return json_safe(
            {
                "has_data": False,
                "dataset": dataset,
                "filters": filters,
                "kpis": empty_kpis,
                "monthly_trends": [],
                "category_sales": [],
                "top_products": [],
                "least_products": [],
                "loss_making_products": [],
                "recent_orders": [],
                "insights": [],
                "insight_summary": empty_insights,
                "stock_recommendations": [],
                "stock_summary": empty_insights,
                "generated_at": utc_now(),
            }
        )

    monthly = monthly_frame(df)
    categories = category_frame(df)
    products = product_frame(df)

    total_revenue = float(df["Revenue"].sum())
    total_profit = float(df["Profit"].sum())
    total_cost = float(df["Cost"].sum())
    total_orders = int(df["Order ID"].nunique())
    total_units = int(df["Quantity"].sum())
    avg_order_value = safe_div(total_revenue, total_orders)
    profit_margin = safe_div(total_profit, total_revenue) * 100
    loss_products = products[products["profit"] < 0].sort_values("profit", ascending=True)

    revenue_growth = profit_growth = orders_growth = margin_change = None
    if len(monthly) >= 2:
        last, prev = monthly.iloc[-1], monthly.iloc[-2]
        if prev["revenue"] > 0:
            revenue_growth = safe_div(last["revenue"] - prev["revenue"], prev["revenue"]) * 100
        if prev["profit"] != 0:
            profit_growth = safe_div(last["profit"] - prev["profit"], abs(prev["profit"])) * 100
        if prev["orders"] > 0:
            orders_growth = safe_div(last["orders"] - prev["orders"], prev["orders"]) * 100
        margin_change = float(last["margin_pct"] - prev["margin_pct"])

    product_fields = [
        "product_name", "category", "units_sold", "orders", "revenue", "cost",
        "profit", "margin_pct", "avg_selling_price", "avg_cost_price", "share_pct", "status",
    ]
    top_products = products.sort_values(["units_sold", "revenue"], ascending=[False, False]).head(5)[product_fields]
    least_products = products.sort_values(["units_sold", "revenue"], ascending=[True, True]).head(5)[product_fields]

    orders = (
        df.groupby("Order ID", as_index=False)
        .agg(
            date=("Date", "min"),
            items=("Product Name", "count"),
            units=("Quantity", "sum"),
            revenue=("Revenue", "sum"),
            profit=("Profit", "sum"),
        )
        .rename(columns={"Order ID": "order_id"})
    )
    orders["date"] = pd.to_datetime(orders["date"]).dt.strftime("%Y-%m-%d")
    orders["margin_pct"] = [
        safe_div(profit, revenue) * 100 for profit, revenue in zip(orders["profit"], orders["revenue"])
    ]
    orders = orders.sort_values(["date", "order_id"], ascending=[False, False]).head(6)
    orders = round_columns(orders, ["revenue", "profit", "margin_pct"])

    best_row = monthly.loc[monthly["revenue"].idxmax()]
    top_category = categories.iloc[0]["category"] if not categories.empty else None

    kpis = {
        "total_revenue": round(total_revenue, 2),
        "total_profit": round(total_profit, 2),
        "total_cost": round(total_cost, 2),
        "total_orders": total_orders,
        "total_units": total_units,
        "avg_order_value": round(avg_order_value, 2),
        "profit_margin": round(profit_margin, 2),
        "loss_making_products": int(len(loss_products)),
        "top_category": top_category,
        "best_month": best_row["label"],
        "revenue_growth_pct": None if revenue_growth is None else round(revenue_growth, 2),
        "profit_growth_pct": None if profit_growth is None else round(profit_growth, 2),
        "orders_growth_pct": None if orders_growth is None else round(orders_growth, 2),
        "margin_change_pts": None if margin_change is None else round(margin_change, 2),
    }

    # The dashboard embeds the automatically generated insights and stock
    # recommendations so the UI can render everything from a single request.
    insights_data = get_insights(conn, dataset_id, filters)
    stock = insights_data.get("stock_recommendations", [])
    stock_summary = {
        "stock_items": len(stock),
        "increase_count": sum(1 for item in stock if item["recommendation"] == "Increase stock"),
        "reduce_count": sum(1 for item in stock if item["recommendation"] == "Reduce stock"),
        "review_count": sum(1 for item in stock if item["recommendation"] == "Review pricing"),
        "maintain_count": sum(1 for item in stock if item["recommendation"] == "Maintain stock"),
    }

    return json_safe(
        {
            "has_data": True,
            "dataset": dataset,
            "filters": filters,
            "kpis": kpis,
            "monthly_trends": records(monthly),
            "category_sales": records(categories),
            "top_products": records(top_products),
            "least_products": records(least_products),
            "loss_making_products": records(loss_products[product_fields]),
            "recent_orders": records(orders),
            "insights": insights_data.get("insights", []),
            "insight_summary": insights_data.get("summary", empty_insights),
            "stock_recommendations": stock,
            "stock_summary": stock_summary,
            "generated_at": utc_now(),
        }
    )


# ---------------------------------------------------------------------------
# Product analytics
# ---------------------------------------------------------------------------
def get_products(
    conn,
    dataset_id: int,
    filters: dict,
    *,
    search: str = "",
    sort: str = "revenue",
    order: str = "desc",
    page: int = 1,
    per_page: int = 8,
    status: str = "",
) -> dict:
    filters = _validate_filters(filters)
    df = load_sales(conn, dataset_id, filters)
    products = product_frame(df)
    if products.empty:
        return json_safe(
            {
                "has_data": False,
                "items": [],
                "total": 0,
                "page": 1,
                "per_page": per_page,
                "pages": 1,
                "summary": {
                    "total_products": 0, "top_by_units": None, "top_by_revenue": None,
                    "least_by_units": None, "loss_making_count": 0,
                },
                "sort": sort, "order": order, "search": search, "status": status,
            }
        )

    summary = {
        "total_products": int(len(products)),
        "total_units": int(products["units_sold"].sum()),
        "total_revenue": round(float(products["revenue"].sum()), 2),
        "total_profit": round(float(products["profit"].sum()), 2),
        "top_by_units": records(
            products.sort_values(["units_sold", "revenue"], ascending=[False, False]).head(1)[
                ["product_name", "category", "units_sold", "revenue", "profit", "margin_pct"]
            ]
        )[0],
        "top_by_revenue": records(
            products.sort_values(["revenue", "profit"], ascending=[False, False]).head(1)[
                ["product_name", "category", "units_sold", "revenue", "profit", "margin_pct"]
            ]
        )[0],
        "least_by_units": records(
            products.sort_values(["units_sold", "revenue"], ascending=[True, True]).head(1)[
                ["product_name", "category", "units_sold", "revenue", "profit", "margin_pct"]
            ]
        )[0],
        "loss_making_count": int((products["profit"] < 0).sum()),
    }

    search = (search or "").strip()
    if search:
        mask = products["product_name"].str.contains(search, case=False, regex=False, na=False) | products[
            "category"
        ].str.contains(search, case=False, regex=False, na=False)
        products = products[mask]

    status = (status or "").strip().lower()
    if status == "loss":
        products = products[products["profit"] < 0]
    elif status == "low":
        products = products[(products["profit"] >= 0) & (products["margin_pct"] < 25)]
    elif status == "healthy":
        products = products[(products["profit"] >= 0) & (products["margin_pct"] >= 25)]
    else:
        status = ""

    sort_column = PRODUCT_SORT_COLUMNS.get(sort, "revenue")
    ascending = str(order).lower() == "asc"
    if sort_column == "product_name":
        products = products.sort_values(sort_column, ascending=ascending, kind="mergesort")
    else:
        products = products.sort_values(
            [sort_column, "product_name"],
            ascending=[ascending, True],
            kind="mergesort",
        )

    total = int(len(products))
    per_page = max(5, min(int(per_page or 8), 50))
    pages = max(1, math.ceil(total / per_page))
    page = max(1, min(int(page or 1), pages))
    start = (page - 1) * per_page
    page_items = products.iloc[start:start + per_page]

    return json_safe(
        {
            "has_data": total > 0,
            "items": records(page_items),
            "total": total,
            "page": page,
            "per_page": per_page,
            "pages": pages,
            "summary": summary,
            "sort": sort_column if sort in PRODUCT_SORT_COLUMNS else "revenue",
            "order": "asc" if ascending else "desc",
            "search": search,
            "status": status,
        }
    )


# ---------------------------------------------------------------------------
# Forecast
# ---------------------------------------------------------------------------
def get_forecast(conn, dataset_id: int, filters: dict) -> dict:
    filters = _validate_filters(filters)
    df = load_sales(conn, dataset_id, filters)
    if df.empty:
        return json_safe(
            {"has_data": False, "can_forecast": False, "message": "No sales match the current filters.", "history": [], "projection": [], "next_month": None}
        )

    monthly = monthly_frame(df)
    history_base = monthly[["month", "label", "revenue", "profit", "orders", "units"]].rename(
        columns={"revenue": "actual_revenue", "profit": "actual_profit", "orders": "actual_orders", "units": "actual_units"}
    )

    if len(monthly) < 2:
        return json_safe(
            {
                "has_data": True,
                "can_forecast": False,
                "message": "At least 2 months of sales history are needed to forecast the next month. Try widening the date range.",
                "history": records(history_base.assign(trend_revenue=history_base["actual_revenue"])),
                "projection": [],
                "next_month": None,
                "metrics": {"months_used": int(len(monthly))},
            }
        )

    t = np.arange(len(monthly), dtype=float)
    y = monthly["revenue"].to_numpy(dtype=float)
    slope, intercept = np.polyfit(t, y, 1)
    fitted = intercept + slope * t

    ss_res = float(np.sum((y - fitted) ** 2))
    ss_tot = float(np.sum((y - np.mean(y)) ** 2))
    r_squared = 1.0 - ss_res / ss_tot if ss_tot > 0 else 1.0
    residual_std = math.sqrt(ss_res / (len(t) - 2)) if len(t) > 2 else 0.0

    total_revenue = float(monthly["revenue"].sum())
    total_profit = float(monthly["profit"].sum())
    total_orders = int(monthly["orders"].sum())
    total_units = int(monthly["units"].sum())
    avg_margin = safe_div(total_profit, total_revenue)
    avg_order_value = safe_div(total_revenue, total_orders)
    avg_unit_price = safe_div(total_revenue, total_units)

    last_month = str(monthly.iloc[-1]["month"])
    last_actual = float(monthly.iloc[-1]["revenue"])
    t_mean = float(np.mean(t))
    t_ss = float(np.sum((t - t_mean) ** 2))

    projection = []
    for step in range(1, 4):
        t_future = float(len(monthly) - 1 + step)
        predicted = max(0.0, intercept + slope * t_future)
        future_period = pd.Period(last_month, freq="M") + step
        month_key = future_period.strftime("%Y-%m")
        if residual_std > 0 and t_ss > 0:
            standard_error = residual_std * math.sqrt(1 + 1 / len(t) + ((t_future - t_mean) ** 2) / t_ss)
        else:
            standard_error = 0.0
        low = max(0.0, predicted - 1.28 * standard_error)
        high = predicted + 1.28 * standard_error
        projection.append(
            {
                "month": month_key,
                "label": future_period.strftime("%b %Y"),
                "predicted_revenue": round(predicted, 2),
                "predicted_profit": round(predicted * avg_margin, 2),
                "predicted_orders": int(round(safe_div(predicted, avg_order_value))),
                "predicted_units": int(round(safe_div(predicted, avg_unit_price))),
                "confidence_low": round(low, 2),
                "confidence_high": round(high, 2),
            }
        )

    next_month = projection[0]
    comparison_pct = None
    if last_actual > 0:
        comparison_pct = safe_div(next_month["predicted_revenue"] - last_actual, last_actual) * 100

    avg_monthly_growth = None
    first_actual = float(monthly.iloc[0]["revenue"])
    if first_actual > 0 and len(monthly) > 1:
        avg_monthly_growth = ((last_actual / first_actual) ** (1 / (len(monthly) - 1)) - 1) * 100

    history = history_base.copy()
    history["trend_revenue"] = np.maximum(0.0, fitted).round(2)
    history = round_columns(history, ["actual_revenue", "actual_profit", "trend_revenue"])

    assumptions = [
        "Forecast uses a simple linear trend fitted to monthly revenue in the selected date range.",
        "Profit is estimated using the average profit margin across the same period.",
        "Orders and units are estimated from average order value and average selling price.",
        "The confidence range is an 80% band based on how much actual revenue varied from the trend.",
        "Seasonality, promotions and one-off events are not modelled — use this as a planning guide, not a guarantee.",
    ]

    return json_safe(
        {
            "has_data": True,
            "can_forecast": True,
            "message": None,
            "next_month": next_month,
            "projection": projection,
            "comparison_pct": None if comparison_pct is None else round(comparison_pct, 2),
            "direction": "up" if slope > 0 else "down" if slope < 0 else "flat",
            "history": records(history),
            "metrics": {
                "months_used": int(len(monthly)),
                "slope_per_month": round(float(slope), 2),
                "intercept": round(float(intercept), 2),
                "r_squared": round(float(r_squared), 3),
                "residual_std": round(float(residual_std), 2),
                "avg_monthly_growth_pct": None if avg_monthly_growth is None else round(float(avg_monthly_growth), 2),
                "avg_profit_margin_pct": round(avg_margin * 100, 2),
                "avg_order_value": round(avg_order_value, 2),
                "avg_unit_price": round(avg_unit_price, 2),
                "total_revenue": round(total_revenue, 2),
                "total_profit": round(total_profit, 2),
            },
            "assumptions": assumptions,
            "generated_at": utc_now(),
        }
    )


# ---------------------------------------------------------------------------
# Smart insights & stock recommendations
# ---------------------------------------------------------------------------
def _product_monthly_units(df: pd.DataFrame) -> pd.DataFrame:
    all_months = continuous_months(df)
    if not all_months:
        return pd.DataFrame()
    pivot = df.pivot_table(index="Product Name", columns="Month", values="Quantity", aggfunc="sum", fill_value=0)
    pivot = pivot.reindex(columns=all_months, fill_value=0).fillna(0)
    return pivot.sort_index()


def get_insights(conn, dataset_id: int, filters: dict) -> dict:
    filters = _validate_filters(filters)
    df = load_sales(conn, dataset_id, filters)
    if df.empty:
        return json_safe(
            {
                "has_data": False, "insights": [], "stock_recommendations": [],
                "summary": {"total_insights": 0, "high_priority": 0, "stock_items": 0},
                "generated_at": utc_now(),
            }
        )

    monthly = monthly_frame(df)
    categories = category_frame(df)
    products = product_frame(df)

    total_revenue = float(df["Revenue"].sum())
    total_profit = float(df["Profit"].sum())
    total_orders = int(df["Order ID"].nunique())
    total_units = int(df["Quantity"].sum())
    margin = safe_div(total_profit, total_revenue) * 100

    insights: list[dict] = []

    def add_insight(kind: str, title: str, description: str, action: str, priority: str = "Medium", metric: str | None = None):
        insights.append(
            {"type": kind, "title": title, "description": description, "action": action, "priority": priority, "metric": metric}
        )

    # 1. Overall profitability
    if total_profit < 0:
        add_insight(
            "warning",
            "The selected period is running at a loss",
            f"Revenue of ${total_revenue:,.2f} is below total cost, producing a net loss of ${abs(total_profit):,.2f} ({margin:.1f}% margin).",
            "Review prices, discounts and the loss-making products listed below before increasing order volume.",
            "High",
            f"{margin:.1f}% margin",
        )
    elif margin < 15:
        add_insight(
            "warning",
            "Profit margin is thin",
            f"Sales generated ${total_revenue:,.2f} in revenue and ${total_profit:,.2f} in profit — a {margin:.1f}% margin across {total_orders:,} orders.",
            "Look for small price increases or supplier savings on your lowest-margin products.",
            "High",
            f"{margin:.1f}% margin",
        )
    else:
        add_insight(
            "positive",
            "Healthy profitability on ${:,.0f} in sales".format(total_revenue),
            f"The selected period generated ${total_revenue:,.2f} in revenue, ${total_profit:,.2f} in profit and a {margin:.1f}% profit margin from {total_orders:,} orders.",
            "Protect your best sellers' stock cover and keep an eye on product-level margins as you grow.",
            "Low",
            f"{margin:.1f}% margin",
        )

    # 2. Latest month momentum
    if len(monthly) >= 2:
        last, prev = monthly.iloc[-1], monthly.iloc[-2]
        growth = safe_div(last["revenue"] - prev["revenue"], prev["revenue"]) * 100
        if growth >= 3:
            add_insight(
                "positive",
                f"Sales momentum is building in {last['label']}",
                f"Revenue rose {growth:.1f}% from ${prev['revenue']:,.2f} in {prev['label']} to ${last['revenue']:,.2f} in {last['label']}. Orders changed from {int(prev['orders'])} to {int(last['orders'])}.",
                "Make sure your top-selling sizes and colours can cover the higher demand.",
                "Medium",
                f"+{growth:.1f}% MoM",
            )
        elif growth <= -3:
            add_insight(
                "warning",
                f"Sales slowed in {last['label']}",
                f"Revenue fell {abs(growth):.1f}% from ${prev['revenue']:,.2f} in {prev['label']} to ${last['revenue']:,.2f} in {last['label']}.",
                "Check whether this is seasonal. Consider a targeted promotion or bundle on strong-margin products.",
                "High",
                f"{growth:.1f}% MoM",
            )
        else:
            add_insight(
                "neutral",
                f"Sales held steady in {last['label']}",
                f"Revenue moved {growth:+.1f}% month over month, from ${prev['revenue']:,.2f} to ${last['revenue']:,.2f}.",
                "Use the stable period to test a new bundle or campaign on your highest-margin category.",
                "Low",
                f"{growth:+.1f}% MoM",
            )
    else:
        add_insight(
            "neutral",
            "Only one month of data in this view",
            "Trend, momentum and month-over-month insights need at least two months of sales. Widen the date range to unlock them.",
            "Remove or widen the date filter to compare performance over time.",
            "Low",
            "1 month",
        )

    # 3. Best month
    if len(monthly) >= 1:
        best = monthly.loc[monthly["revenue"].idxmax()]
        best_share = safe_div(best["revenue"], total_revenue) * 100
        add_insight(
            "positive",
            f"Best month: {best['label']}",
            f"{best['label']} delivered ${best['revenue']:,.2f} in revenue ({best_share:.1f}% of the period total) and ${best['profit']:,.2f} in profit.",
            "Look at what campaigns, launches or seasonal demand drove the peak and plan to repeat them next year.",
            "Low",
            f"${best['revenue']:,.0f}",
        )

    # 4. Category concentration
    if not categories.empty:
        top_cat = categories.iloc[0]
        share = float(top_cat["share_pct"])
        kind = "opportunity" if share > 55 else "positive"
        add_insight(
            kind,
            f"{top_cat['category']} leads your category mix",
            f"{top_cat['category']} contributes ${top_cat['revenue']:,.2f} ({share:.1f}% of revenue) at a {top_cat['margin_pct']:.1f}% margin.",
            "Keep stock cover focused on this category, and test one bundle or campaign in a smaller category to diversify revenue.",
            "Medium" if share > 55 else "Low",
            f"{share:.1f}% of revenue",
        )

        highest_margin = categories.sort_values(["margin_pct", "revenue"], ascending=[False, False]).iloc[0]
        add_insight(
            "opportunity",
            f"{highest_margin['category']} has the strongest margin",
            f"{highest_margin['category']} earns a {highest_margin['margin_pct']:.1f}% margin on ${highest_margin['revenue']:,.2f} of revenue, but represents {highest_margin['share_pct']:.1f}% of total sales.",
            "Feature this category in bundles, upsells and email campaigns to lift overall profitability.",
            "Medium",
            f"{highest_margin['margin_pct']:.1f}% margin",
        )

    # 5. Top product
    top_product = products.sort_values(["units_sold", "revenue"], ascending=[False, False]).iloc[0]
    add_insight(
        "positive",
        f"Hero product: {top_product['product_name']}",
        f"It sold {int(top_product['units_sold']):,} units across {int(top_product['orders']):,} orders, generating ${top_product['revenue']:,.2f} ({top_product['share_pct']:.1f}% of revenue) at a {top_product['margin_pct']:.1f}% margin.",
        "Prioritise stock availability and feature it in your next campaign, but avoid over-ordering beyond the demand forecast.",
        "High",
        f"{int(top_product['units_sold']):,} units",
    )

    # 6. Loss-making products
    loss_products = products[products["profit"] < 0].sort_values("profit", ascending=True)
    if not loss_products.empty:
        names = ", ".join(loss_products["product_name"].head(4).tolist())
        extra = f" and {len(loss_products) - 4} more" if len(loss_products) > 4 else ""
        total_loss = float(loss_products["profit"].sum())
        add_insight(
            "warning",
            f"{len(loss_products)} product{'s' if len(loss_products) != 1 else ''} selling below cost",
            f"{names}{extra} lost ${abs(total_loss):,.2f} in total. The biggest loss is {loss_products.iloc[0]['product_name']} at ${loss_products.iloc[0]['profit']:,.2f} ({loss_products.iloc[0]['margin_pct']:.1f}% margin).",
            "Raise prices, renegotiate supply costs or discontinue these items. Pause reorders until pricing is fixed.",
            "High",
            f"-${abs(total_loss):,.0f}",
        )

    # 7. Low margin products (excluding losses)
    low_margin = products[(products["profit"] >= 0) & (products["margin_pct"] < 25)].sort_values("margin_pct")
    if not low_margin.empty:
        names = ", ".join(low_margin["product_name"].head(4).tolist())
        add_insight(
            "opportunity",
            "Low-margin products need attention",
            f"{names} earn less than a 25% margin. The lowest is {low_margin.iloc[0]['product_name']} at {low_margin.iloc[0]['margin_pct']:.1f}%.",
            "Test a small price increase, reduce discounting or negotiate a better cost price on these styles.",
            "Medium",
            f"{len(low_margin)} product{'s' if len(low_margin) != 1 else ''}",
        )

    # 8. Slowest mover
    least_product = products.sort_values(["units_sold", "revenue"], ascending=[True, True]).iloc[0]
    if least_product["profit"] >= 0:
        add_insight(
            "opportunity",
            f"Slowest mover: {least_product['product_name']}",
            f"It sold {int(least_product['units_sold']):,} units and generated ${least_product['revenue']:,.2f} in revenue — the lowest unit volume in this view.",
            "Try a bundle with a best seller or a small markdown before committing to another large order.",
            "Low",
            f"{int(least_product['units_sold']):,} units",
        )

    # ------------------------------------------------------------------
    # Stock recommendations
    # ------------------------------------------------------------------
    monthly_units = _product_monthly_units(df)
    all_months = list(monthly_units.columns)
    n_months = len(all_months)
    max_units = float(products["units_sold"].max()) if not products.empty else 0.0
    stock_recommendations: list[dict] = []

    for _, product in products.iterrows():
        name = product["product_name"]
        series = monthly_units.loc[name].to_numpy(dtype=float) if name in monthly_units.index else np.zeros(n_months)
        avg_monthly = float(np.mean(series)) if n_months else 0.0
        window = min(3, n_months)
        recent_avg = float(np.mean(series[-window:])) if window else 0.0
        if n_months >= 4:
            previous_avg = float(np.mean(series[-6:-3])) if n_months >= 6 else float(np.mean(series[:1]))
            trend_pct = safe_div(recent_avg - previous_avg, previous_avg) * 100 if previous_avg > 0 else (100.0 if recent_avg > 0 else 0.0)
        elif n_months >= 2:
            prev = float(series[-2])
            trend_pct = safe_div(series[-1] - prev, prev) * 100 if prev > 0 else (100.0 if series[-1] > 0 else 0.0)
        else:
            trend_pct = 0.0

        trend_factor = 1.0
        if trend_pct > 15:
            trend_factor = 1.10
        elif trend_pct < -15:
            trend_factor = 0.90
        forecast_units = max(0, int(round((0.6 * recent_avg + 0.4 * avg_monthly) * trend_factor)))
        last_month_units = int(series[-1]) if n_months else 0

        if product["profit"] < 0:
            recommendation = "Review pricing"
            suggested_units = 0
            priority = "High"
            reason = (
                f"Selling below cost ({product['margin_pct']:.1f}% margin). Pause reorders and fix pricing before buying more stock."
            )
        elif trend_pct < -20 or (avg_monthly < max(1.0, max_units / 60) and product["units_sold"] < products["units_sold"].median()):
            recommendation = "Reduce stock"
            suggested_units = max(0, math.ceil(forecast_units * 0.75)) if forecast_units > 0 else 0
            priority = "Medium"
            reason = (
                f"Units are slowing ({trend_pct:+.1f}% trend) with {avg_monthly:.1f} average sales per month. Order less and consider a bundle or markdown."
            )
        elif trend_pct > 15 or product["units_sold"] >= max_units * 0.80:
            recommendation = "Increase stock"
            suggested_units = max(forecast_units + 2, math.ceil(forecast_units * 1.25))
            priority = "High"
            reason = (
                f"Strong demand: {int(product['units_sold']):,} units sold and a {trend_pct:+.1f}% recent trend. Suggested cover includes a 25% safety buffer."
            )
        else:
            recommendation = "Maintain stock"
            suggested_units = max(1, math.ceil(forecast_units * 1.10)) if forecast_units > 0 else 0
            priority = "Low" if avg_monthly < 1.5 else "Medium"
            reason = (
                f"Steady demand of about {avg_monthly:.1f} units per month ({trend_pct:+.1f}% recent trend). Keep a normal safety buffer."
            )

        stock_recommendations.append(
            {
                "product_name": name,
                "category": product["category"],
                "units_sold": int(product["units_sold"]),
                "avg_monthly_units": round(avg_monthly, 1),
                "last_month_units": last_month_units,
                "trend_pct": round(float(trend_pct), 1),
                "forecast_units": int(forecast_units),
                "suggested_stock_units": int(suggested_units),
                "recommendation": recommendation,
                "priority": priority,
                "profit_margin_pct": round(float(product["margin_pct"]), 1),
                "reason": reason,
            }
        )

    priority_order = {"High": 0, "Medium": 1, "Low": 2}
    stock_recommendations.sort(key=lambda item: (priority_order.get(item["priority"], 3), -item["units_sold"]))

    high_priority = sum(1 for item in insights if item["priority"] == "High")
    return json_safe(
        {
            "has_data": True,
            "insights": insights,
            "stock_recommendations": stock_recommendations,
            "summary": {
                "total_insights": len(insights),
                "high_priority": high_priority,
                "stock_items": len(stock_recommendations),
                "increase_count": sum(1 for item in stock_recommendations if item["recommendation"] == "Increase stock"),
                "reduce_count": sum(1 for item in stock_recommendations if item["recommendation"] == "Reduce stock"),
                "review_count": sum(1 for item in stock_recommendations if item["recommendation"] == "Review pricing"),
            },
            "generated_at": utc_now(),
        }
    )


# ---------------------------------------------------------------------------
# Reports
# ---------------------------------------------------------------------------
def _summary_dataframe(dataset: dict | None, filters: dict, dashboard: dict) -> pd.DataFrame:
    kpis = dashboard.get("kpis", {})
    rows = [
        ("Dataset", (dataset or {}).get("name", "—")),
        ("Source file", (dataset or {}).get("source_filename", "—")),
        ("Date range covered by dataset", f"{(dataset or {}).get('date_min', '—')} to {(dataset or {}).get('date_max', '—')}"),
        ("Active filters", ", ".join(f"{k}={v}" for k, v in filters.items() if v) or "None"),
        ("Report generated at (UTC)", utc_now()),
        ("Total revenue", f"${kpis.get('total_revenue', 0):,.2f}"),
        ("Total profit", f"${kpis.get('total_profit', 0):,.2f}"),
        ("Total cost", f"${kpis.get('total_cost', 0):,.2f}"),
        ("Profit margin", f"{kpis.get('profit_margin', 0):.2f}%"),
        ("Total orders", f"{kpis.get('total_orders', 0):,}"),
        ("Units sold", f"{kpis.get('total_units', 0):,}"),
        ("Average order value", f"${kpis.get('avg_order_value', 0):,.2f}"),
        ("Loss-making products", f"{kpis.get('loss_making_products', 0)}"),
        ("Top category", kpis.get("top_category") or "—"),
        ("Best month", kpis.get("best_month") or "—"),
    ]
    return pd.DataFrame(rows, columns=["Metric", "Value"])


def _forecast_frames(forecast: dict) -> tuple[pd.DataFrame, pd.DataFrame]:
    if forecast.get("can_forecast"):
        projection = pd.DataFrame(forecast["projection"])
        projection = projection.rename(
            columns={
                "month": "Month",
                "label": "Month Label",
                "predicted_revenue": "Predicted Revenue",
                "predicted_profit": "Predicted Profit",
                "predicted_orders": "Predicted Orders",
                "predicted_units": "Predicted Units",
                "confidence_low": "Confidence Low (80%)",
                "confidence_high": "Confidence High (80%)",
            }
        )
        history = pd.DataFrame(forecast["history"]).rename(
            columns={
                "month": "Month",
                "label": "Month Label",
                "actual_revenue": "Actual Revenue",
                "actual_profit": "Actual Profit",
                "actual_orders": "Actual Orders",
                "actual_units": "Actual Units",
                "trend_revenue": "Trend Revenue",
            }
        )
    else:
        projection = pd.DataFrame(
            {"Note": [forecast.get("message") or "Forecast is not available for the selected filters."]}
        )
        history = pd.DataFrame(forecast.get("history") or [])
    return projection, history


def build_report(conn, dataset_id: int, filters: dict, report_type: str, fmt: str) -> tuple[bytes, str, int]:
    """Generate a CSV or Excel report and return (bytes, filename, row_count)."""

    report_type = (report_type or "full").lower()
    fmt = (fmt or "xlsx").lower()
    if report_type not in REPORT_TYPES:
        raise DataValidationError("Unknown report type.")
    if fmt not in {"csv", "xlsx"}:
        raise DataValidationError("Unsupported report format. Choose CSV or Excel (.xlsx).")
    if report_type == "full" and fmt != "xlsx":
        raise DataValidationError("The full analytics workbook is only available as an Excel (.xlsx) file.")

    filters = _validate_filters(filters)
    dataset = get_dataset(conn, dataset_id)
    dashboard = get_dashboard(conn, dataset_id, filters)
    df = load_sales(conn, dataset_id, filters)
    monthly = monthly_frame(df)
    categories = category_frame(df)
    products = product_frame(df)
    loss_products = products[products["profit"] < 0].copy()
    forecast = get_forecast(conn, dataset_id, filters)
    insights = get_insights(conn, dataset_id, filters)

    summary_df = _summary_dataframe(dataset, filters, dashboard)
    monthly_out = monthly.rename(
        columns={
            "month": "Month", "label": "Month Label", "revenue": "Revenue", "profit": "Profit",
            "cost": "Cost", "orders": "Orders", "units": "Units Sold", "margin_pct": "Profit Margin (%)",
        }
    )
    categories_out = categories.rename(
        columns={
            "category": "Category", "revenue": "Revenue", "profit": "Profit", "cost": "Cost",
            "units": "Units Sold", "orders": "Orders", "share_pct": "Revenue Share (%)", "margin_pct": "Profit Margin (%)",
        }
    )
    products_out = products.rename(
        columns={
            "product_name": "Product Name", "category": "Category", "units_sold": "Units Sold",
            "orders": "Orders", "revenue": "Revenue", "cost": "Cost", "profit": "Profit",
            "margin_pct": "Profit Margin (%)", "avg_selling_price": "Avg Selling Price",
            "avg_cost_price": "Avg Cost Price", "share_pct": "Revenue Share (%)", "status": "Status",
        }
    )
    loss_out = loss_products.rename(columns={k: v for k, v in {
        "product_name": "Product Name", "category": "Category", "units_sold": "Units Sold",
        "orders": "Orders", "revenue": "Revenue", "cost": "Cost", "profit": "Profit",
        "margin_pct": "Profit Margin (%)", "avg_selling_price": "Avg Selling Price",
        "avg_cost_price": "Avg Cost Price", "share_pct": "Revenue Share (%)", "status": "Status",
    }.items()})
    forecast_out, forecast_history_out = _forecast_frames(forecast)
    stock_out = pd.DataFrame(insights.get("stock_recommendations", []))
    if not stock_out.empty:
        stock_out = stock_out.rename(
            columns={
                "product_name": "Product Name", "category": "Category", "units_sold": "Units Sold",
                "avg_monthly_units": "Avg Monthly Units", "last_month_units": "Last Month Units",
                "trend_pct": "Recent Trend (%)", "forecast_units": "Forecast Units (Next Month)",
                "suggested_stock_units": "Suggested Stock Units", "recommendation": "Recommendation",
                "priority": "Priority", "profit_margin_pct": "Profit Margin (%)", "reason": "Reason",
            }
        )
    insights_out = pd.DataFrame(insights.get("insights", []))
    if not insights_out.empty:
        insights_out = insights_out.rename(
            columns={"type": "Type", "title": "Title", "description": "Description", "action": "Recommended Action", "priority": "Priority", "metric": "Key Metric"}
        )

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    filename = f"fashionpulse_{report_type}_report_{timestamp}.{fmt}"

    single_frames: dict[str, tuple[pd.DataFrame, int]] = {
        "summary": (summary_df, len(summary_df)),
        "monthly": (monthly_out, len(monthly_out)),
        "products": (products_out, len(products_out)),
        "forecast": (forecast_out, len(forecast_out)),
        "stock": (stock_out, len(stock_out)),
        "insights": (insights_out, len(insights_out)),
    }

    if fmt == "csv":
        frame, row_count = single_frames[report_type]
        csv_text = frame.to_csv(index=False)
        return csv_text.encode("utf-8-sig"), filename, row_count

    buffer = io.BytesIO()
    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        if report_type == "full":
            sheets: list[tuple[str, pd.DataFrame]] = [
                ("Summary", summary_df),
                ("Monthly Trends", monthly_out),
                ("Category Sales", categories_out),
                ("Product Performance", products_out),
                ("Loss-Making Products", loss_out),
                ("Sales Forecast", forecast_out),
                ("Forecast History", forecast_history_out),
                ("Stock Recommendations", stock_out),
                ("Smart Insights", insights_out),
            ]
            if forecast.get("assumptions"):
                sheets.append(("Forecast Notes", pd.DataFrame({"Assumption": forecast["assumptions"]})))
            for sheet_name, frame in sheets:
                frame.to_excel(writer, sheet_name=sheet_name[:31], index=False)
            row_count = int(len(products_out))
        else:
            frame, row_count = single_frames[report_type]
            frame.to_excel(writer, sheet_name=report_type.title()[:31], index=False)
            if report_type == "forecast":
                forecast_history_out.to_excel(writer, sheet_name="Forecast History", index=False)
                if forecast.get("assumptions"):
                    pd.DataFrame({"Assumption": forecast["assumptions"]}).to_excel(writer, sheet_name="Forecast Notes", index=False)

        workbook = writer.book
        header_fill = PatternFill("solid", fgColor="6D28D9")
        header_font = Font(bold=True, color="FFFFFF")
        for worksheet in workbook.worksheets:
            worksheet.freeze_panes = "A2"
            for cell in worksheet[1]:
                cell.fill = header_fill
                cell.font = header_font
                cell.alignment = Alignment(vertical="center")
            for column_cells in worksheet.columns:
                max_length = 0
                column_letter = column_cells[0].column_letter
                for cell in column_cells:
                    value = "" if cell.value is None else str(cell.value)
                    max_length = max(max_length, len(value))
                worksheet.column_dimensions[column_letter].width = min(max(max_length + 3, 12), 60)

    return buffer.getvalue(), filename, row_count

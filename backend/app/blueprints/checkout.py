# Copyright (c) 2026 Andrew Wolverton. All Rights Reserved.
# app/checkout.py

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any

from flask import Blueprint, current_app, jsonify, request

checkout_bp = Blueprint("checkout_bp", __name__)


# -----------------------------
# DB
# -----------------------------
def db_path() -> str:
    configured = os.getenv("DB_PATH", "").strip()
    if configured:
        return configured
    return os.path.join(os.path.dirname(__file__), "orders.sqlite3")


def connect() -> sqlite3.Connection:
    con = sqlite3.connect(db_path())
    con.row_factory = sqlite3.Row
    return con


def init_db() -> None:
    con = connect()
    try:
        con.execute(
            """
            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                payment_mode TEXT NOT NULL,
                currency TEXT NOT NULL,
                store TEXT,
                email TEXT,
                notes TEXT,
                subtotal_cents INTEGER NOT NULL,
                tax_cents INTEGER NOT NULL,
                shipping_cents INTEGER NOT NULL,
                discount_cents INTEGER NOT NULL,
                total_cents INTEGER NOT NULL,
                items_json TEXT NOT NULL,
                payment_instructions TEXT,
                external_reference TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        con.commit()
    finally:
        con.close()


@checkout_bp.before_app_request
def _ensure_db() -> None:
    init_db()


# -----------------------------
# Env helpers
# -----------------------------
def _env_str(name: str, default: str = "") -> str:
    value = os.getenv(name)
    if value is None:
        return default
    return str(value).strip()


def _env_int(name: str, default: int = 0) -> int:
    raw = os.getenv(name)
    if raw is None or str(raw).strip() == "":
        return default
    try:
        return int(str(raw).strip())
    except Exception:
        current_app.logger.warning(
            "Invalid int for %s=%r; using default=%r",
            name,
            raw,
            default,
        )
        return default


# -----------------------------
# Helpers
# -----------------------------
def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _new_order_id() -> str:
    return f"ord_{uuid.uuid4().hex[:20]}"


def _clean_str(value: Any, default: str = "") -> str:
    if value is None:
        return default
    return str(value).strip()


def _to_int(value: Any, default: int = 0) -> int:
    try:
        return int(float(value))
    except Exception:
        return default


def _normalize_items(items: Any) -> list[dict[str, Any]]:
    if not isinstance(items, list):
        return []

    normalized: list[dict[str, Any]] = []

    for raw in items:
        if not isinstance(raw, dict):
            continue

        name = _clean_str(raw.get("name"), "Item")
        sku = _clean_str(raw.get("sku"))
        product_id = _clean_str(raw.get("product_id") or raw.get("id"))
        inv_id = _clean_str(raw.get("inv_id") or raw.get("inventory_id"))
        quantity = max(1, _to_int(raw.get("quantity", raw.get("qty", 1)), 1))
        unit_amount_cents = max(0, _to_int(raw.get("unit_amount_cents"), 0))

        normalized.append(
            {
                "id": product_id,
                "product_id": product_id,
                "inv_id": inv_id,
                "inventory_id": inv_id,
                "name": name,
                "sku": sku,
                "quantity": quantity,
                "qty": quantity,
                "unit_amount_cents": unit_amount_cents,
                "line_total_cents": quantity * unit_amount_cents,
            }
        )

    return normalized


def _calc_subtotal_cents(items: list[dict[str, Any]]) -> int:
    return sum(int(item["line_total_cents"]) for item in items)


def _status_for_payment_mode(payment_mode: str) -> str:
    mode = payment_mode.upper()
    if mode == "MANUAL":
        return "awaiting_manual_payment"
    if mode == "INVOICE":
        return "awaiting_invoice"
    if mode == "EXTERNAL":
        return "pending_external_payment"
    return "pending"


# -----------------------------
# Routes
# -----------------------------
@checkout_bp.get("/api/checkout/config")
def checkout_config():
    return jsonify(
        {
            "ok": True,
            "payment_mode": _env_str("PAYMENT_MODE", "MANUAL").upper(),
            "currency": _env_str("CURRENCY", "usd").lower(),
            "payment_instructions": _env_str(
                "PAYMENT_INSTRUCTIONS",
                "Pay on pickup/invoice/external processor. Operator confirms payment.",
            ),
            "tax_bps": _env_int("TAX_BPS", 0),
            "shipping_cents": _env_int("SHIPPING_CENTS", 0),
            "discount_cents": _env_int("DISCOUNT_CENTS", 0),
        }
    )


@checkout_bp.post("/api/checkout")
def checkout():
    data = request.get_json(silent=True) or {}

    items = _normalize_items(data.get("items"))
    if not items:
        return jsonify({"ok": False, "error": "No valid items supplied."}), 400

    store = _clean_str(data.get("store"), "main")
    email = _clean_str(
        data.get("email") or (data.get("customer") or {}).get("email")
    )
    notes = _clean_str(data.get("notes"))
    external_reference = _clean_str(data.get("external_reference"))

    # --- payment configuration (manual/external/invoice) ---
    currency = _env_str("CURRENCY", "usd").lower()
    tax_bps = _env_int("TAX_BPS", 0)  # 600 = 6.00%
    shipping_cents = max(0, _env_int("SHIPPING_CENTS", 0))
    discount_cents = max(0, _env_int("DISCOUNT_CENTS", 0))
    payment_mode = _env_str("PAYMENT_MODE", "MANUAL").upper()
    payment_instructions = _env_str(
        "PAYMENT_INSTRUCTIONS",
        "Pay on pickup/invoice/external processor. Operator confirms payment.",
    )

    subtotal_cents = _calc_subtotal_cents(items)
    tax_cents = max(0, (subtotal_cents * tax_bps) // 10000)
    pre_total_cents = subtotal_cents + tax_cents + shipping_cents
    total_cents = max(0, pre_total_cents - discount_cents)

    if total_cents <= 0:
        return jsonify(
            {
                "ok": False,
                "error": "Checkout total must be greater than zero.",
                "items": items,
            }
        ), 400

    order_id = _new_order_id()
    status = _status_for_payment_mode(payment_mode)
    created_at = _now_iso()

    con = connect()
    try:
        cur = con.cursor()
        cur.execute(
            """
            INSERT INTO orders (
                id,
                status,
                payment_mode,
                currency,
                store,
                email,
                notes,
                subtotal_cents,
                tax_cents,
                shipping_cents,
                discount_cents,
                total_cents,
                items_json,
                payment_instructions,
                external_reference,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                order_id,
                status,
                payment_mode,
                currency,
                store,
                email,
                notes,
                subtotal_cents,
                tax_cents,
                shipping_cents,
                discount_cents,
                total_cents,
                json.dumps(items),
                payment_instructions,
                external_reference,
                created_at,
            ),
        )
        con.commit()
    finally:
        con.close()

    return jsonify(
        {
            "ok": True,
            "order_id": order_id,
            "status": status,
            "payment_mode": payment_mode,
            "payment_instructions": payment_instructions,
            "currency": currency,
            "store": store,
            "email": email,
            "amounts": {
                "subtotal_cents": subtotal_cents,
                "tax_cents": tax_cents,
                "shipping_cents": shipping_cents,
                "discount_cents": discount_cents,
                "total_cents": total_cents,
            },
            "items": items,
            "created_at": created_at,
        }
    ), 201


@checkout_bp.get("/api/orders")
def list_orders():
    con = connect()
    try:
        rows = con.execute(
            """
            SELECT
                id,
                status,
                payment_mode,
                currency,
                store,
                email,
                notes,
                subtotal_cents,
                tax_cents,
                shipping_cents,
                discount_cents,
                total_cents,
                items_json,
                payment_instructions,
                external_reference,
                created_at
            FROM orders
            ORDER BY created_at DESC
            """
        ).fetchall()
    finally:
        con.close()

    out = []
    for row in rows:
        out.append(
            {
                "id": row["id"],
                "status": row["status"],
                "payment_mode": row["payment_mode"],
                "currency": row["currency"],
                "store": row["store"],
                "email": row["email"],
                "notes": row["notes"],
                "subtotal_cents": row["subtotal_cents"],
                "tax_cents": row["tax_cents"],
                "shipping_cents": row["shipping_cents"],
                "discount_cents": row["discount_cents"],
                "total_cents": row["total_cents"],
                "items": json.loads(row["items_json"] or "[]"),
                "payment_instructions": row["payment_instructions"],
                "external_reference": row["external_reference"],
                "created_at": row["created_at"],
            }
        )

    return jsonify(out)
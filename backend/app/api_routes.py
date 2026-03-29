# Copyright (c) 2025-2026 Andrew Wolverton. All Rights Reserved.
# backend/app/api_routes.py

from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

api_bp = Blueprint("api_bp", __name__)

# Shares the same DB used by stripe_routes.py
ORDERS_DB = os.path.join(os.path.dirname(__file__), "orders.sqlite3")


def _connect_orders() -> sqlite3.Connection:
    conn = sqlite3.connect(ORDERS_DB)
    conn.row_factory = sqlite3.Row
    return conn


def _init_orders_db() -> None:
    os.makedirs(os.path.dirname(ORDERS_DB), exist_ok=True)
    with _connect_orders() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS orders (
              id TEXT PRIMARY KEY,
              status TEXT NOT NULL,
              amount INTEGER NOT NULL,
              currency TEXT NOT NULL,
              email TEXT,
              raw_json TEXT NOT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()


@api_bp.before_app_request
def _ensure_orders_db():
    _init_orders_db()


@api_bp.get("/api/health")
def health():
    return jsonify({
        "ok": True,
        "service": "iamtheone-v2-backend",
        "ts": datetime.now(timezone.utc).isoformat(),
    }), 200


@api_bp.get("/api/orders")
@api_bp.get("/api/orders/list")
def list_orders():
    limit = request.args.get("limit", "80")
    try:
        n = max(1, min(500, int(limit)))
    except Exception:
        n = 80

    with _connect_orders() as conn:
        rows = conn.execute(
            """
            SELECT id, status, amount, currency, email, created_at
            FROM orders
            ORDER BY datetime(created_at) DESC
            LIMIT ?
            """
            , (n,)
        ).fetchall()

    orders = []
    for r in rows:
        orders.append({
            "id": r["id"],
            "status": r["status"],
            "amount": int(r["amount"]),
            "currency": r["currency"],
            "email": r["email"],
            "created_at": r["created_at"],
            # front-end convenience:
            "total": (int(r["amount"]) / 100.0) if r["amount"] is not None else None,
            "items": [],
        })

    return jsonify({"ok": True, "orders": orders}), 200


# Copyright (c) 2025 Andrew Wolverton. All Rights Reserved.
# backend/app/inventory_routes.py

import os
import sqlite3
from typing import Optional

from flask import Blueprint, request, jsonify

inventory_bp = Blueprint("inventory_bp", __name__)

DB_PATH = os.path.join(os.path.dirname(__file__), "inventory.sqlite3")


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS inventory (
              id TEXT PRIMARY KEY,
              name TEXT,
              sku TEXT,
              stock INTEGER NOT NULL DEFAULT 0,
              store TEXT DEFAULT 'main',
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()


@inventory_bp.before_app_request
def _ensure_db():
    init_db()


@inventory_bp.get("/api/inventory")
def get_inventory():
    """
    Returns: { ok: true, inventory: [ {id,name,sku,stock,store,updated_at}, ... ] }
    """
    limit = request.args.get("limit", "300")
    try:
        n = max(1, min(2000, int(limit)))
    except Exception:
        n = 300

    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT id, name, sku, stock, store, updated_at
            FROM inventory
            ORDER BY datetime(updated_at) DESC
            LIMIT ?
            """,
            (n,),
        ).fetchall()

    return jsonify(
        {
            "ok": True,
            "inventory": [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "sku": r["sku"],
                    "stock": r["stock"],
                    "store": r["store"],
                    "updated_at": r["updated_at"],
                }
                for r in rows
            ],
        }
    ), 200


@inventory_bp.post("/api/inventory/set")
def set_inventory():
    """
    Expects JSON: { "id": "...", "stock": 12, "name": "...", "sku": "...", "store": "main" }
    Returns: { ok: true, id, stock, store }
    """
    data = request.get_json(silent=True) or {}

    item_id = str(data.get("id") or "").strip()
    if not item_id:
        return jsonify({"ok": False, "error": "Missing id"}), 400

    try:
        stock = int(data.get("stock"))
    except Exception:
        return jsonify({"ok": False, "error": "Invalid stock"}), 400

    name: Optional[str] = data.get("name")
    sku: Optional[str] = data.get("sku")
    store = str(data.get("store") or "main").strip() or "main"

    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO inventory (id, name, sku, stock, store, updated_at)
            VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(id) DO UPDATE SET
              name = COALESCE(excluded.name, inventory.name),
              sku = COALESCE(excluded.sku, inventory.sku),
              stock = excluded.stock,
              store = excluded.store,
              updated_at = CURRENT_TIMESTAMP
            """,
            (item_id, name, sku, stock, store),
        )
        conn.commit()

    return jsonify({"ok": True, "id": item_id, "stock": stock, "store": store}), 200

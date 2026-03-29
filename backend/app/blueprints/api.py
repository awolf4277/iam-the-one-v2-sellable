from __future__ import annotations

from datetime import datetime, timezone
from flask import Blueprint, jsonify
from ..db import connect

api_bp = Blueprint("api", __name__)

@api_bp.get("/api/health")
def health():
    return jsonify(ok=True, service="iamtheone-v2-backend", ts=datetime.now(timezone.utc).isoformat())

@api_bp.get("/api/orders")
def list_orders():
    con = connect()
    try:
        cur = con.cursor()
        cur.execute(
            "SELECT id, store, status, amount_cents, currency, customer_email, items_json, created_at "
            "FROM orders ORDER BY created_at DESC LIMIT 200"
        )
        rows = [dict(r) for r in cur.fetchall()]
        return jsonify(ok=True, orders=rows)
    finally:
        con.close()

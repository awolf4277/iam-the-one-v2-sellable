from __future__ import annotations

import json
import uuid
from datetime import datetime
from flask import Blueprint, jsonify, request
from ..db import connect
from .inventory import ensure_inventory_table, seed_inventory_if_empty
from .catalog import ensure_catalog_table, seed_catalog_from_inventory

orders_bp = Blueprint("orders", __name__)

def ensure_orders_table(cur) -> None:
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS orders (
          id TEXT PRIMARY KEY,
          store TEXT NOT NULL,
          status TEXT NOT NULL,
          amount_cents INTEGER NOT NULL,
          currency TEXT NOT NULL,
          customer_email TEXT,
          items_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
        """
    )

def create_order_txn(cur, store: str, items: list[dict], email: str = ""):
    # normalize
    norm = []
    for it in items:
        pid = (it.get("id") or "").strip().lower()
        try:
            qty = int(it.get("qty") or 0)
        except Exception:
            qty = 0
        if not pid or qty <= 0:
            raise ValueError("each item needs id + qty > 0")
        norm.append((pid, qty))

    # price items from catalog
    amount = 0
    priced = []
    for pid, qty in norm:
        cur.execute("SELECT price_cents FROM catalog WHERE lower(id)=lower(?)", (pid,))
        row = cur.fetchone()
        if not row:
            raise ValueError(f"catalog missing product: {pid}")
        price_cents = int(row["price_cents"])
        amount += price_cents * qty
        priced.append((pid, qty, price_cents))

    # check + decrement stock
    for pid, qty, _price in priced:
        cur.execute(
            "SELECT stock FROM inventory WHERE lower(store)=lower(?) AND lower(id)=lower(?)",
            (store, pid),
        )
        r = cur.fetchone()
        stock = int(r["stock"]) if r else 0
        if stock < qty:
            raise ValueError(f"insufficient stock for {pid}: have {stock}, need {qty}")

        cur.execute(
            """
            UPDATE inventory
            SET stock = stock - ?, updated_at = CURRENT_TIMESTAMP
            WHERE lower(store)=lower(?) AND lower(id)=lower(?)
            """,
            (qty, store, pid),
        )

    order_id = uuid.uuid4().hex[:12]
    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    cur.execute(
        """
        INSERT INTO orders (id, store, status, amount_cents, currency, customer_email, items_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (order_id, store, "created", int(amount), "usd", (email or "").strip(), json.dumps(norm), now),
    )

    return order_id, int(amount)

@orders_bp.post("/api/orders/create")
def create_order():
    data = request.get_json(silent=True) or {}
    store = (data.get("store") or "main").strip().lower()
    items = data.get("items") or []
    customer = data.get("customer") or {}
    email = (customer.get("email") or "").strip()

    if not isinstance(items, list) or not items:
        return jsonify(ok=False, error="items must be a non-empty list"), 400

    con = connect()
    cur = con.cursor()

    ensure_inventory_table(cur)
    seed_inventory_if_empty(cur, store)

    ensure_catalog_table(cur)
    seed_catalog_from_inventory(cur, store)

    ensure_orders_table(cur)

    try:
        cur.execute("BEGIN")
        order_id, amount = create_order_txn(cur, store, items, email=email)
        con.commit()
        return jsonify(ok=True, order_id=order_id, amount_cents=amount)
    except Exception as e:
        con.rollback()
        return jsonify(ok=False, error=str(e)), 400
    finally:
        con.close()

@orders_bp.get("/api/orders/list")
@orders_bp.get("/api/orders")
def list_orders():
    store = (request.args.get("store") or "main").strip().lower()
    con = connect()
    cur = con.cursor()
    ensure_orders_table(cur)
    cur.execute(
        """
        SELECT id, store, status, amount_cents, currency, customer_email, items_json, created_at
        FROM orders
        WHERE lower(store)=lower(?)
        ORDER BY created_at DESC
        LIMIT 200
        """,
        (store,),
    )
    rows = [dict(r) for r in cur.fetchall()]
    con.close()
    return jsonify(ok=True, store=store, rows=len(rows), orders=rows)

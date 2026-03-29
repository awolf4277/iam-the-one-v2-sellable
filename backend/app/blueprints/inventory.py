from __future__ import annotations

from flask import Blueprint, jsonify, request
from ..db import connect

inventory_bp = Blueprint("inventory", __name__)

def ensure_inventory_table(cur) -> None:
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS inventory (
          store TEXT NOT NULL,
          id TEXT NOT NULL,
          name TEXT,
          sku TEXT,
          stock INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (store, id)
        )
        """
    )

def seed_inventory_if_empty(cur, store: str) -> None:
    # Seed exactly 100 items: item-002..item-100 (99) + tv (1) = 100
    cur.execute("SELECT COUNT(*) AS c FROM inventory WHERE lower(store)=lower(?)", (store,))
    c = int(cur.fetchone()["c"])
    if c > 0:
        return

    rows = []
    for n in range(2, 101):  # 2..100
        pid = f"item-{n:03d}"
        rows.append((store, pid, f"Product {n:03d}", f"SKU-{n:05d}", 25))
    rows.append((store, "tv", "4K Smart TV", "TV-4K-001", 12))

    cur.executemany(
        """
        INSERT INTO inventory (store, id, name, sku, stock)
        VALUES (?, ?, ?, ?, ?)
        """,
        rows,
    )

@inventory_bp.get("/api/inventory")
def get_inventory():
    store = (request.args.get("store") or "main").strip().lower()

    con = connect()
    cur = con.cursor()
    ensure_inventory_table(cur)
    seed_inventory_if_empty(cur, store)
    con.commit()

    cur.execute(
        """
        SELECT id, COALESCE(name, id) AS name, COALESCE(sku, '') AS sku,
               stock, store, updated_at
        FROM inventory
        WHERE lower(store)=lower(?)
        ORDER BY lower(id)
        """,
        (store,),
    )
    items = [dict(r) for r in cur.fetchall()]
    con.close()
    return jsonify(ok=True, inventory=items)

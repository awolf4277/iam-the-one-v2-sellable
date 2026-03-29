from __future__ import annotations

from flask import Blueprint, jsonify, request
from ..db import connect
from .inventory import ensure_inventory_table, seed_inventory_if_empty

catalog_bp = Blueprint("catalog", __name__)

def ensure_catalog_table(cur) -> None:
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS catalog (
          id TEXT PRIMARY KEY,
          name TEXT,
          category TEXT,
          price_cents INTEGER NOT NULL,
          image_url TEXT
        )
        """
    )

def seed_catalog_from_inventory(cur, store: str) -> None:
    # Create 100 catalog rows aligned to inventory ids
    cur.execute("SELECT COUNT(*) AS c FROM catalog")
    if int(cur.fetchone()["c"]) > 0:
        return

    cur.execute(
        """
        SELECT id, COALESCE(NULLIF(name,''), id) AS name
        FROM inventory
        WHERE lower(store)=lower(?)
        ORDER BY lower(id)
        """,
        (store,),
    )
    rows = cur.fetchall()
    if not rows:
        return

    cats = ["Displays","Input","Audio","Compute","Storage","Networking","Office","Gaming","SmartHome","Accessories"]

    items = []
    for i, r in enumerate(rows, start=1):
        pid = (r["id"] or "").strip().lower()
        nm = r["name"] or pid

        # deterministic: item-002 becomes 998 cents (matches your earlier output)
        price_cents = ((i % 20) + 1) * 499
        category = cats[(i - 1) % len(cats)]
        image_url = f"https://picsum.photos/seed/{pid}/600/600"

        items.append((pid, nm, category, int(price_cents), image_url))

    cur.executemany(
        """
        INSERT OR REPLACE INTO catalog (id, name, category, price_cents, image_url)
        VALUES (?, ?, ?, ?, ?)
        """,
        items,
    )

@catalog_bp.get("/api/catalog")
def get_catalog():
    store = (request.args.get("store") or "main").strip().lower()

    con = connect()
    cur = con.cursor()

    ensure_inventory_table(cur)
    seed_inventory_if_empty(cur, store)

    ensure_catalog_table(cur)
    seed_catalog_from_inventory(cur, store)

    con.commit()

    # join inventory + catalog so frontend gets stock + price + image in one call
    cur.execute(
        """
        SELECT
          i.store,
          lower(i.id) AS id,
          COALESCE(c.name, i.name, i.id) AS name,
          COALESCE(i.sku, '') AS sku,
          COALESCE(c.category, 'Accessories') AS category,
          COALESCE(c.price_cents, 999) AS price_cents,
          COALESCE(c.image_url, '') AS image_url,
          i.stock
        FROM inventory i
        LEFT JOIN catalog c ON lower(c.id) = lower(i.id)
        WHERE lower(i.store)=lower(?)
        ORDER BY lower(i.id)
        """,
        (store,),
    )

    rows = [dict(r) for r in cur.fetchall()]
    con.close()
    return jsonify(ok=True, store=store, rows=len(rows), catalog=rows)

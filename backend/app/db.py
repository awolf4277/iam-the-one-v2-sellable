import os
import sqlite3
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from flask import Flask


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS catalog (
  id TEXT PRIMARY KEY,
  sku TEXT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  image_url TEXT,
  store TEXT NOT NULL DEFAULT 'main'
);

CREATE TABLE IF NOT EXISTS inventory (
  id TEXT NOT NULL,
  sku TEXT,
  name TEXT NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  store TEXT NOT NULL DEFAULT 'main',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (id, store)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  store TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  raw_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
"""


def _project_root() -> Path:
    # backend/app/db.py -> backend/
    return Path(__file__).resolve().parents[1]


def _db_path(app: Optional[Flask] = None) -> str:
    # priority: app.config["DB_PATH"] -> env DB_PATH -> backend/instance/iamtheone.sqlite3
    if app is not None:
        cfg = (app.config.get("DB_PATH") or "").strip()
        if cfg:
            return cfg
        return str(Path(app.instance_path) / "iamtheone.sqlite3")

    envp = (os.getenv("DB_PATH") or "").strip()
    if envp:
        return envp

    return str(_project_root() / "instance" / "iamtheone.sqlite3")


def connect(app: Optional[Flask] = None) -> sqlite3.Connection:
    path = _db_path(app)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path)
    con.row_factory = sqlite3.Row
    return con


def _seed_rows(store: str = "main") -> List[Dict[str, Any]]:
    store = (store or "main").strip().lower()
    cats = ["Displays","Input","Audio","Compute","Storage","Networking","Office","Gaming","SmartHome","Accessories"]
    rows: List[Dict[str, Any]] = []

    # Items 002..100 (99 items) + one "tv" = 100 rows total
    # Pricing pattern matches your earlier outputs: item-002 price_cents=998, item-003=1497, etc.
    for n in range(2, 101):
        cat = cats[(n - 2) % len(cats)]
        rows.append({
            "id": f"item-{n:03d}",
            "sku": f"SKU-{n:05d}",
            "name": f"Product {n:03d}",
            "category": cat,
            "price_cents": 499 + ((n - 1) * 499),   # item-002 => 998, item-003 => 1497...
            "image_url": f"https://picsum.photos/seed/item-{n:03d}/600/600",
            "stock": 25,
            "store": store,
        })

    rows.append({
        "id": "tv",
        "sku": "TV-4K-001",
        "name": "4K Smart TV",
        "category": "Accessories",
        "price_cents": 499,
        "image_url": "https://picsum.photos/seed/tv/600/600",
        "stock": 12,
        "store": store,
    })

    return rows


def _seed_if_empty(con: sqlite3.Connection, store: str) -> None:
    store = (store or "main").strip().lower()
    cur = con.cursor()

    cur.execute("SELECT COUNT(*) AS c FROM catalog WHERE lower(store)=lower(?)", (store,))
    cat_count = int(cur.fetchone()["c"] or 0)

    cur.execute("SELECT COUNT(*) AS c FROM inventory WHERE lower(store)=lower(?)", (store,))
    inv_count = int(cur.fetchone()["c"] or 0)

    if cat_count > 0 and inv_count > 0:
        return

    rows = _seed_rows(store=store)

    # Upsert catalog (id is PK)
    cur.executemany(
        """
        INSERT INTO catalog (id, sku, name, category, price_cents, image_url, store)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            sku=excluded.sku,
            name=excluded.name,
            category=excluded.category,
            price_cents=excluded.price_cents,
            image_url=excluded.image_url,
            store=excluded.store
        """,
        [(r["id"], r["sku"], r["name"], r["category"], r["price_cents"], r["image_url"], r["store"]) for r in rows],
    )

    # Upsert inventory per store (composite PK: id+store)
    cur.executemany(
        """
        INSERT INTO inventory (id, sku, name, stock, store)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id, store) DO UPDATE SET
            sku=excluded.sku,
            name=excluded.name,
            stock=excluded.stock,
            updated_at=datetime('now')
        """,
        [(r["id"], r["sku"], r["name"], int(r["stock"]), r["store"]) for r in rows],
    )

    con.commit()


def init_db(app: Flask) -> None:
    """
    Ensures schema exists and seeds default store (and other allowed stores).
    """
    con = connect(app)
    try:
        con.executescript(SCHEMA_SQL)

        default_store = (app.config.get("STORE_DEFAULT") or "main").strip().lower()
        _seed_if_empty(con, store=default_store)

        allowed = app.config.get("ALLOWED_STORES") or []
        for s in allowed:
            s = str(s).strip().lower()
            if s:
                _seed_if_empty(con, store=s)

    finally:
        con.close()


def new_order_id() -> str:
    return uuid.uuid4().hex[:12]

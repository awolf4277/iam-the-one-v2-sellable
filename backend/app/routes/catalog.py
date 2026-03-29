from flask import Blueprint, current_app, jsonify, request
from ..db import connect

catalog_bp = Blueprint("catalog", __name__)

@catalog_bp.get("/api/catalog")
def get_catalog():
    store = (request.args.get("store") or current_app.config.get("STORE_DEFAULT", "main")).strip().lower()

    con = connect(current_app)
    try:
        cur = con.cursor()
        cur.execute(
            """
            SELECT id, sku, name, category, price_cents, image_url, store
            FROM catalog
            WHERE lower(store)=lower(?)
            ORDER BY id
            """,
            (store,),
        )
        items = [dict(r) for r in cur.fetchall()]
    finally:
        con.close()

    return jsonify({"ok": True, "store": store, "rows": len(items), "catalog": items})

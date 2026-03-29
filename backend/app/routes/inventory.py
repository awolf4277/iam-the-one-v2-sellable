from flask import Blueprint, current_app, jsonify, request
from ..db import connect

inventory_bp = Blueprint("inventory", __name__)

@inventory_bp.get("/api/inventory")
def get_inventory():
    store = (request.args.get("store") or current_app.config.get("STORE_DEFAULT", "main")).strip().lower()

    con = connect(current_app)
    try:
        cur = con.cursor()
        cur.execute(
            """
            SELECT id, sku, name, stock, store, updated_at
            FROM inventory
            WHERE lower(store)=lower(?)
            ORDER BY id
            """,
            (store,),
        )
        rows = [dict(r) for r in cur.fetchall()]
    finally:
        con.close()

    return jsonify({"ok": True, "inventory": rows})

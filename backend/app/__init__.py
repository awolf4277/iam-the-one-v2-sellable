import os
import importlib
from typing import List, Dict, Any

from dotenv import load_dotenv
from flask import Flask
from flask_cors import CORS

from .db import init_db


def _cors_origins() -> List[str]:
    raw = (os.getenv("CORS_ORIGINS") or "").strip()
    if raw:
        return [o.strip() for o in raw.split(",") if o.strip()]
    return [
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:4173",
        "http://localhost:4173",
    ]


def _load_config(app: Flask) -> Dict[str, Any]:
    try:
        cfg_mod = importlib.import_module("app.config")
    except Exception:
        return {}

    for fn_name in ("build_config", "get_config", "make_config", "config"):
        fn = getattr(cfg_mod, fn_name, None)
        if callable(fn):
            try:
                return dict(fn(app))
            except TypeError:
                try:
                    return dict(fn())
                except Exception:
                    pass
            except Exception:
                pass

    for dict_name in ("CONFIG", "DEFAULT_CONFIG"):
        val = getattr(cfg_mod, dict_name, None)
        if isinstance(val, dict):
            return dict(val)

    return {}


def create_app() -> Flask:
    load_dotenv()

    app = Flask(__name__, instance_relative_config=True)
    os.makedirs(app.instance_path, exist_ok=True)

    app.config.from_mapping(_load_config(app))

    CORS(app, resources={r"/api/*": {"origins": _cors_origins()}}, supports_credentials=False)

    init_db(app)

    from .api_routes import api_bp
    from .inventory_routes import inventory_bp
    from .routes.catalog import catalog_bp
    from .routes.checkout import checkout_bp

    app.register_blueprint(api_bp)
    app.register_blueprint(inventory_bp)
    app.register_blueprint(catalog_bp)
    app.register_blueprint(checkout_bp)

    return app

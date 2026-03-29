import os
from flask_cors import CORS

def _parse_origins():
    """
    Comma-separated list in env var CORS_ORIGINS.
    Example:
      CORS_ORIGINS=http://127.0.0.1:5173,http://127.0.0.1:4173,https://your-frontend.onrender.com
    """
    raw = (os.getenv("CORS_ORIGINS") or "").strip()
    if raw:
        return [o.strip() for o in raw.split(",") if o.strip()]

    # sane local defaults
    return [
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:4173",
        "http://localhost:4173",
    ]

def apply_cors(app):
    origins = _parse_origins()

    CORS(
        app,
        resources={r"/api/*": {"origins": origins}},
        supports_credentials=False,
    )

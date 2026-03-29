from flask import Blueprint, jsonify
from datetime import datetime, timezone

health_bp = Blueprint("health", __name__)

@health_bp.get("/health")
@health_bp.get("/api/health")
def health():
    return jsonify({
        "ok": True,
        "service": "iamtheone-v2-backend",
        "ts": datetime.now(timezone.utc).isoformat()
    })

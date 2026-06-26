"""Önkoşul diyagramı — OBS proxy sunucusu."""
from __future__ import annotations

import os
import sys
import threading
import time

from flask import Flask, jsonify, request, send_from_directory

from obs_client import (
    build_plan_graph,
    get_faculties,
    get_plan_iterations,
    get_plan_types,
    get_programs,
    plan_graph_to_dict,
)

APP = Flask(__name__, static_folder="static", static_url_path="")
CACHE: dict[int, tuple[float, dict]] = {}
CACHE_TTL = 60 * 60  # 1 saat
BUILD_LOCK = threading.Lock()
BUILD_STATUS: dict[str, object] = {"busy": False, "planId": None, "message": ""}


def _cache_get(plan_id: int) -> dict | None:
    entry = CACHE.get(plan_id)
    if not entry:
        return None
    ts, payload = entry
    if time.time() - ts > CACHE_TTL:
        del CACHE[plan_id]
        return None
    return payload


def _cache_set(plan_id: int, payload: dict) -> None:
    CACHE[plan_id] = (time.time(), payload)


@APP.get("/")
def index():
    return send_from_directory(APP.static_folder, "index.html")


@APP.get("/api/faculties")
def api_faculties():
    try:
        return jsonify(get_faculties())
    except Exception as exc:  # noqa: BLE001
        return jsonify({"error": str(exc)}), 502


@APP.get("/api/plan-types")
def api_plan_types():
    return jsonify(get_plan_types())


@APP.get("/api/programs")
def api_programs():
    birim_id = request.args.get("birimId", "")
    plan_type = request.args.get("planType", "lisans")
    if not birim_id:
        return jsonify({"error": "birimId gerekli"}), 400
    try:
        return jsonify(get_programs(birim_id, plan_type))
    except Exception as exc:  # noqa: BLE001
        return jsonify({"error": str(exc)}), 502


@APP.get("/api/plans")
def api_plans():
    program_code = request.args.get("programCode", "")
    plan_type = request.args.get("planType", "lisans")
    if not program_code:
        return jsonify({"error": "programCode gerekli"}), 400
    try:
        return jsonify(get_plan_iterations(program_code, plan_type))
    except Exception as exc:  # noqa: BLE001
        return jsonify({"error": str(exc)}), 502


@APP.get("/api/status")
def api_status():
    return jsonify(BUILD_STATUS)


@APP.get("/api/plan/<int:plan_id>")
def api_plan(plan_id: int):
    cached = _cache_get(plan_id)
    if cached:
        return jsonify(cached)

    with BUILD_LOCK:
        cached = _cache_get(plan_id)
        if cached:
            return jsonify(cached)

        BUILD_STATUS.update(
            {
                "busy": True,
                "planId": plan_id,
                "message": "ÖBS'den ders planı ve önkoşullar çekiliyor…",
            }
        )
        try:
            graph = build_plan_graph(plan_id)
            payload = plan_graph_to_dict(graph)
            _cache_set(plan_id, payload)
            return jsonify(payload)
        except Exception as exc:  # noqa: BLE001
            return jsonify({"error": str(exc)}), 502
        finally:
            BUILD_STATUS.update({"busy": False, "planId": None, "message": ""})


def main():
    port = int(os.environ.get("PORT", 8765))
    host = os.environ.get("HOST", "127.0.0.1")
    print(f"Önkoşul diyagramı: http://{host}:{port}")
    print("Veri kaynağı: https://obs.itu.edu.tr")
    APP.run(host=host, port=port, debug=False, threaded=True)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        port = int(sys.argv[1])
        os.environ["PORT"] = str(port)
    main()

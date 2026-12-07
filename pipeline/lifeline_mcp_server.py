#!/usr/bin/env python3
"""
生命线 · Lifeline MCP Server (v3.0, Stdio JSON-RPC 2.0)
提供 12 项核心 MCP 工具 + 3 项只读上下文资源：
  - 定位与真实路网: resolve_ip_geolocation, geocode_global_place, compute_osm_safe_route
  - 海量时空媒体与防伪: ingest_theater_media_batch, audit_media_authenticity, query_media_spacetime_window
  - 视频转录与多语翻译: transcribe_and_translate_video, translate_dossier_and_captions
  - OSINT 核验与发布运维: list_pending_raw_events, cross_check_outage_and_thermal, verify_raw_event, rebuild_pointcloud_and_publish
"""

from __future__ import annotations

import hashlib
import json
import math
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from build_geo_db import lookup_ip_v4, search_geonames
from evidence_api import CONFLICT_GAZETTEER
from export_static_json import load_env_file, run_psql
from osm_router import compute_street_safe_route, extract_nearby_osm_aid_pois


DEFAULT_ENV_FILE = Path("/opt/silent-pulse/.env")
DEFAULT_DATA_DIR = Path("/opt/silent-pulse/web/dist/data")
DEFAULT_GEO_SQLITE = Path("/opt/silent-pulse/data/geo.sqlite")
DEFAULT_ROAD_CACHE = Path("/opt/silent-pulse/data/road_tile_cache")


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def tool_resolve_ip_geolocation(ip: str) -> dict[str, Any]:
    hit = lookup_ip_v4(DEFAULT_GEO_SQLITE, ip.strip())
    if hit:
        return {"ok": True, "method": "geoip_offline", "zeroUpload": True, **hit}
    return {"ok": False, "method": "geoip_offline", "error": "IP not found in offline IPv4 blocks"}


def tool_geocode_global_place(query: str, lang: str = "en", limit: int = 8) -> dict[str, Any]:
    raw_q = query.strip()
    low_q = raw_q.lower()
    hits: list[dict[str, Any]] = []
    for aliases, entry in CONFLICT_GAZETTEER:
        if any(a == low_q or low_q in a or a in low_q for a in aliases):
            hits.append({**entry, "source": "Lifeline Gazetteer"})
    for g in search_geonames(DEFAULT_GEO_SQLITE, raw_q, limit=limit):
        if not any(abs(h["lat"] - g["lat"]) < 0.04 and abs(h["lng"] - g["lng"]) < 0.04 for h in hits):
            hits.append(g)
    try:
        qs = urllib.parse.urlencode({"q": raw_q, "limit": min(5, limit), "lang": "en" if lang not in ("de", "fr", "en") else lang})
        req = urllib.request.Request(
            f"https://photon.komoot.io/api/?{qs}",
            headers={"User-Agent": "Lifeline-MCP/3.1"},
        )
        with urllib.request.urlopen(req, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            for feat in data.get("features") or []:
                c = (feat.get("geometry") or {}).get("coordinates") or []
                p = feat.get("properties") or {}
                if len(c) >= 2:
                    plat, plng = round(float(c[1]), 5), round(float(c[0]), 5)
                    if not any(abs(h["lat"] - plat) < 0.03 and abs(h["lng"] - plng) < 0.03 for h in hits):
                        hits.append(
                            {
                                "id": f"osm-{p.get('osm_id', 'x')}",
                                "name": p.get("name") or raw_q,
                                "countryCode": str(p.get("countrycode") or "").upper(),
                                "lat": plat,
                                "lng": plng,
                                "source": "OSM Photon",
                            }
                        )
    except Exception:
        pass
    return {"query": raw_q, "results": hits[:limit]}


def tool_find_nearby_osm_aid_hubs(lat: float, lng: float, radius_km: float = 12.0) -> dict[str, Any]:
    pois = extract_nearby_osm_aid_pois(lat, lng, cache_dir=DEFAULT_ROAD_CACHE, radius_km=radius_km, limit=14)
    return {"origin": {"lat": lat, "lng": lng}, "pois": pois}


def tool_compute_osm_safe_route(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> dict[str, Any]:
    hazards: list[dict[str, float]] = []
    redlines_path = DEFAULT_DATA_DIR / "redlines.json"
    if redlines_path.exists():
        for rl in json.loads(redlines_path.read_text("utf-8")):
            if rl.get("status") in ("destroyed", "damaged", "suspended"):
                hazards.append({"lat": float(rl["lat"]), "lng": float(rl["lng"]), "bufferKm": 1.6})
    return compute_street_safe_route(
        origin_lat, origin_lng, dest_lat, dest_lng, hazards, cache_dir=DEFAULT_ROAD_CACHE
    )


def tool_list_pending(limit: int = 20) -> dict[str, Any]:
    env_vars = load_env_file(DEFAULT_ENV_FILE)
    if not env_vars.get("PGPASSWORD"):
        return {"error": "PGPASSWORD missing in /opt/silent-pulse/.env"}
    safe_limit = max(1, min(100, int(limit)))
    raw = run_psql(
        f"""
        SELECT COALESCE(json_agg(row_obj), '[]'::json)::text
        FROM (
          SELECT id, source_name, external_id, to_char(fetched_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS fetched_at,
                 to_char(event_date, 'YYYY-MM-DD') AS event_date, lat, lng, verification_status,
                 left(raw_payload::text, 240) AS preview
          FROM raw_source_events
          WHERE verification_status = 'pending_review'
          ORDER BY fetched_at DESC
          LIMIT {safe_limit}
        ) AS row_obj;
        """,
        env_vars,
    )
    return {"pending": json.loads(raw or "[]")}


def tool_cross_check(lat: float, lng: float, radius_km: float = 120.0) -> dict[str, Any]:
    blackouts_path = DEFAULT_DATA_DIR / "blackouts.json"
    nearby_blackouts = []
    if blackouts_path.exists():
        for blk in json.loads(blackouts_path.read_text(encoding="utf-8")):
            dist = haversine_km(lat, lng, float(blk["lat"]), float(blk["lng"]))
            if dist <= radius_km + float(blk.get("radiusKm", 0)):
                nearby_blackouts.append(
                    {
                        "id": blk["id"],
                        "regionName": blk["regionName"],
                        "distanceKm": round(dist, 1),
                        "severity": blk["severity"],
                    }
                )
    return {
        "lat": lat,
        "lng": lng,
        "radiusKm": radius_km,
        "nearbyBlackouts": nearby_blackouts,
        "recommendedCredibility": "blackout_underestimate" if nearby_blackouts else "multi_source_verified",
    }


def tool_verify_raw(event_id: int, status: str, note: str) -> dict[str, Any]:
    if status not in ("verified", "rejected", "needs_redaction"):
        return {"error": "Invalid verification status"}
    env_vars = load_env_file(DEFAULT_ENV_FILE)
    if not env_vars.get("PGPASSWORD"):
        return {"error": "PGPASSWORD missing"}
    safe_note = note.replace("'", "''")[:400]
    run_psql(
        f"""
        UPDATE raw_source_events
        SET verification_status = '{status}',
            reviewer_note = '{safe_note}',
            reviewed_at = NOW()
        WHERE id = {int(event_id)};
        """,
        env_vars,
    )
    return {"ok": True, "id": int(event_id), "status": status}


def tool_audit_media(phash: str, captured_at: str, title: str) -> dict[str, Any]:
    env_vars = load_env_file(DEFAULT_ENV_FILE)
    dup_count = 0
    if env_vars.get("PGPASSWORD") and phash:
        safe_ph = phash.replace("'", "''")
        raw = run_psql(f"SELECT COUNT(*) FROM media_evidence WHERE phash = '{safe_ph}';", env_vars)
        dup_count = int(raw or "0")
    low = title.lower()
    needs_redaction = any(
        k in low for k in ("active shelter", "shelter", "bunker", "underground", "mobile clinic", "防空洞", "流动诊所")
    )
    is_stale = bool(captured_at and captured_at < "2014-01-01")
    return {
        "duplicateHashCount": dup_count,
        "anachronismRisk": is_stale,
        "requiresOpsecFuzz550m": needs_redaction,
        "recommendedAction": (
            "reject_duplicate" if dup_count > 0 else ("fuzz_550m_and_delay" if needs_redaction else "approve")
        ),
    }


def tool_query_media_spacetime(
    west: float,
    south: float,
    east: float,
    north: float,
    from_date: str = "",
    to_date: str = "",
    media_type: str = "ALL",
) -> dict[str, Any]:
    env_vars = load_env_file(DEFAULT_ENV_FILE)
    if not env_vars.get("PGPASSWORD"):
        return {"error": "PGPASSWORD missing"}
    clauses = [
        "is_published = TRUE",
        "media_type IN ('photo', 'video', 'pano_360')",
        "COALESCE(NULLIF(media_url, ''), '') <> ''",
        f"lat BETWEEN {float(south)} AND {float(north)}",
        f"lng BETWEEN {float(west)} AND {float(east)}",
    ]
    if media_type in ("photo", "video", "pano_360"):
        clauses.append(f"media_type = '{media_type}'")
    if from_date:
        clauses.append(f"captured_at >= '{from_date[:10]}'::date")
    if to_date:
        clauses.append(f"captured_at <= '{to_date[:10]}'::date")
    where_sql = " AND ".join(clauses)
    raw = run_psql(
        f"""
        SELECT COALESCE(json_agg(t), '[]'::json)::text
        FROM (
          SELECT id, adm0_iso3, media_type, title_zh, title_en, lat, lng,
                 to_char(captured_at, 'YYYY-MM-DD') AS captured_at, source_name
          FROM media_evidence
          WHERE {where_sql}
          ORDER BY captured_at DESC
          LIMIT 50
        ) t;
        """,
        env_vars,
    )
    return {"items": json.loads(raw or "[]")}


def tool_ingest_media_batch(skip_wikimedia: bool = False) -> dict[str, Any]:
    script_path = Path(__file__).with_name("sync_evidence_sources.py")
    cmd = [sys.executable, str(script_path), "--data-dir", str(DEFAULT_DATA_DIR), "--env-file", str(DEFAULT_ENV_FILE)]
    if skip_wikimedia:
        cmd.append("--skip-wikimedia")
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=240)
    return {"returncode": proc.returncode, "stdout": proc.stdout[-1500:], "stderr": proc.stderr[-500:]}


def tool_transcribe_video(media_id: str, target_langs: list[str] | None = None) -> dict[str, Any]:
    script_path = Path(__file__).with_name("video_transcribe_translate.py")
    if not script_path.exists():
        return {"error": "video_transcribe_translate.py not deployed yet"}
    langs_csv = ",".join(target_langs or ["zh", "zh-TW", "en", "ar", "uk", "ru", "fr", "es"])
    proc = subprocess.run(
        [sys.executable, str(script_path), "--media-id", media_id, "--langs", langs_csv],
        capture_output=True,
        text=True,
        check=False,
        timeout=180,
    )
    return {"returncode": proc.returncode, "stdout": proc.stdout[-1000:], "stderr": proc.stderr[-500:]}


def tool_translate_captions(target_lang: str, texts: list[str]) -> dict[str, Any]:
    env_vars = load_env_file(DEFAULT_ENV_FILE)
    if not env_vars.get("PGPASSWORD"):
        return {"error": "PGPASSWORD missing"}
    cached: dict[str, str] = {}
    for t in texts[:20]:
        h = hashlib.sha256(t.strip().encode("utf-8")).hexdigest()[:32]
        raw = run_psql(
            f"SELECT translated_text FROM dynamic_translations_cache WHERE text_hash='{h}' AND target_lang='{target_lang[:8]}';",
            env_vars,
        )
        cached[t] = raw or t
    return {"targetLang": target_lang, "translations": cached}


def tool_rebuild_and_publish(mode: str = "check") -> dict[str, Any]:
    safe_mode = "export" if mode == "export" else "check"
    script_path = Path(__file__).with_name("export_static_json.py")
    proc = subprocess.run(
        [sys.executable, str(script_path), "--mode", safe_mode],
        capture_output=True,
        text=True,
        check=False,
    )
    return {"returncode": proc.returncode, "stdout": proc.stdout.strip(), "stderr": proc.stderr.strip()}


def read_resource_uri(uri: str) -> dict[str, Any]:
    env_vars = load_env_file(DEFAULT_ENV_FILE)
    if uri == "lifeline://stats/global":
        if env_vars.get("PGPASSWORD"):
            cnt = run_psql(
                "SELECT COUNT(*) FROM media_evidence WHERE is_published = TRUE AND media_type IN ('photo','video','pano_360') AND COALESCE(NULLIF(media_url,''),'') <> '';",
                env_vars,
            )
            subs = run_psql("SELECT COUNT(DISTINCT media_id) FROM media_subtitles;", env_vars)
        else:
            cnt, subs = "0", "0"
        return {"brand": "Lifeline / 生命线", "publishedEvidenceCount": int(cnt or 0), "subtitledVideos": int(subs or 0)}
    if uri == "lifeline://sources/health":
        return {
            "geoOfflineDbExists": DEFAULT_GEO_SQLITE.exists(),
            "osmRoadTileCache": DEFAULT_ROAD_CACHE.exists(),
            "activeConnectors": ["UNOSAT", "Wikimedia Commons", "Internet Archive", "GDELT", "UN OCHA FTS", "IODA", "HDX"],
        }
    if uri == "lifeline://opsec/policy":
        return {
            "activeShelterFuzzMeters": ">=550m deterministic SHA256-seeded spatial shift",
            "phashDeduplication": True,
            "zeroUserLocationUpload": True,
            "graphicGuardDefault": True,
        }
    return {"error": f"Unknown resource: {uri}"}


RESOURCES_SPEC = [
    {"uri": "lifeline://stats/global", "name": "全球生命线实时态势与证据总量", "mimeType": "application/json"},
    {"uri": "lifeline://sources/health", "name": "多源时空抓源与 GeoIP/OSM 底座健康度", "mimeType": "application/json"},
    {"uri": "lifeline://opsec/policy", "name": "战区 OPSEC 脱敏与零位置上报红线策略", "mimeType": "application/json"},
]

TOOLS_SPEC = [
    {
        "name": "resolve_ip_geolocation",
        "description": "使用本机离线 GeoIP 库零外传解析任意国家 IPv4 所属城市坐标",
        "inputSchema": {"type": "object", "properties": {"ip": {"type": "string"}}, "required": ["ip"]},
    },
    {
        "name": "geocode_global_place",
        "description": "全球多语言街道与城市解析（OSM Photon + 离线 GeoNames）",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "lang": {"type": "string", "default": "en"},
                "limit": {"type": "integer", "default": 8},
            },
            "required": ["query"],
        },
    },
    {
        "name": "find_nearby_osm_aid_hubs",
        "description": "从本地缓存 OpenFreeMap z14 POI 矢量层实时抽取起点周围真实医院、诊所、药房与避难设施",
        "inputSchema": {
            "type": "object",
            "properties": {
                "lat": {"type": "number"},
                "lng": {"type": "number"},
                "radius_km": {"type": "number", "default": 12},
            },
            "required": ["lat", "lng"],
        },
    },
    {
        "name": "compute_osm_safe_route",
        "description": "沿 OpenFreeMap z14 真实道路拓扑计算避开交火红线的撤离步行/行车路线",
        "inputSchema": {
            "type": "object",
            "properties": {
                "origin_lat": {"type": "number"},
                "origin_lng": {"type": "number"},
                "dest_lat": {"type": "number"},
                "dest_lng": {"type": "number"},
            },
            "required": ["origin_lat", "origin_lng", "dest_lat", "dest_lng"],
        },
    },
    {
        "name": "ingest_theater_media_batch",
        "description": "触发多源（UNOSAT/Wikimedia/Archive/ReliefWeb）时空实拍与结构证据批量入库",
        "inputSchema": {
            "type": "object",
            "properties": {"skip_wikimedia": {"type": "boolean", "default": False}},
        },
    },
    {
        "name": "audit_media_authenticity",
        "description": "对实拍素材执行 pHash 查重、时空冲突校验及在用庇护所 >=550m OPSEC 脱敏检测",
        "inputSchema": {
            "type": "object",
            "properties": {
                "phash": {"type": "string"},
                "captured_at": {"type": "string"},
                "title": {"type": "string"},
            },
            "required": ["phash", "title"],
        },
    },
    {
        "name": "query_media_spacetime_window",
        "description": "按地理 BBOX 与时间区间查询精确时空现场证据",
        "inputSchema": {
            "type": "object",
            "properties": {
                "west": {"type": "number"},
                "south": {"type": "number"},
                "east": {"type": "number"},
                "north": {"type": "number"},
                "from_date": {"type": "string"},
                "to_date": {"type": "string"},
                "media_type": {"type": "string", "default": "ALL"},
            },
            "required": ["west", "south", "east", "north"],
        },
    },
    {
        "name": "transcribe_and_translate_video",
        "description": "调度视频语音识别与多国语言 WebVTT 双语字幕轨生成",
        "inputSchema": {
            "type": "object",
            "properties": {
                "media_id": {"type": "string"},
                "target_langs": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["media_id"],
        },
    },
    {
        "name": "translate_dossier_and_captions",
        "description": "批量查询与复用动态多语种翻译缓存",
        "inputSchema": {
            "type": "object",
            "properties": {
                "target_lang": {"type": "string"},
                "texts": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["target_lang", "texts"],
        },
    },
    {
        "name": "list_pending_raw_events",
        "description": "查询 PostgreSQL raw_source_events 待核验采集事件队列",
        "inputSchema": {"type": "object", "properties": {"limit": {"type": "integer", "default": 20}}},
    },
    {
        "name": "cross_check_outage_and_thermal",
        "description": "根据经纬度核查是否落入 IODA 通信黑洞低估预警圈",
        "inputSchema": {
            "type": "object",
            "properties": {
                "lat": {"type": "number"},
                "lng": {"type": "number"},
                "radius_km": {"type": "number", "default": 120},
            },
            "required": ["lat", "lng"],
        },
    },
    {
        "name": "verify_raw_event",
        "description": "人工/Agent 核准或驳回 raw_source_events 单条采集记录",
        "inputSchema": {
            "type": "object",
            "properties": {
                "event_id": {"type": "integer"},
                "status": {"type": "string", "enum": ["verified", "rejected", "needs_redaction"]},
                "note": {"type": "string"},
            },
            "required": ["event_id", "status", "note"],
        },
    },
    {
        "name": "rebuild_pointcloud_and_publish",
        "description": "执行 export_static_json.py 静态 JSON 校验或原子导出发布",
        "inputSchema": {
            "type": "object",
            "properties": {"mode": {"type": "string", "enum": ["check", "export"], "default": "check"}},
        },
    },
]


def handle_rpc(msg: dict[str, Any]) -> dict[str, Any] | None:
    req_id = msg.get("id")
    method = msg.get("method", "")
    params = msg.get("params") or {}

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}, "resources": {}},
                "serverInfo": {"name": "lifeline-mcp", "version": "3.0.0"},
            },
        }
    if method == "notifications/initialized":
        return None
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS_SPEC}}
    if method == "resources/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"resources": RESOURCES_SPEC}}
    if method == "resources/read":
        uri = str(params.get("uri") or "")
        payload = read_resource_uri(uri)
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "contents": [{"uri": uri, "mimeType": "application/json", "text": json.dumps(payload, ensure_ascii=False, indent=2)}]
            },
        }
    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}
        if name == "resolve_ip_geolocation":
            out = tool_resolve_ip_geolocation(args["ip"])
        elif name == "geocode_global_place":
            out = tool_geocode_global_place(args["query"], args.get("lang", "en"), args.get("limit", 8))
        elif name == "find_nearby_osm_aid_hubs":
            out = tool_find_nearby_osm_aid_hubs(args["lat"], args["lng"], args.get("radius_km", 12.0))
        elif name == "compute_osm_safe_route":
            out = tool_compute_osm_safe_route(
                args["origin_lat"], args["origin_lng"], args["dest_lat"], args["dest_lng"]
            )
        elif name == "ingest_theater_media_batch":
            out = tool_ingest_media_batch(bool(args.get("skip_wikimedia", False)))
        elif name == "audit_media_authenticity":
            out = tool_audit_media(args["phash"], args.get("captured_at", ""), args["title"])
        elif name == "query_media_spacetime_window":
            out = tool_query_media_spacetime(
                args["west"],
                args["south"],
                args["east"],
                args["north"],
                args.get("from_date", ""),
                args.get("to_date", ""),
                args.get("media_type", "ALL"),
            )
        elif name == "transcribe_and_translate_video":
            out = tool_transcribe_video(args["media_id"], args.get("target_langs"))
        elif name == "translate_dossier_and_captions":
            out = tool_translate_captions(args["target_lang"], args["texts"])
        elif name == "list_pending_raw_events":
            out = tool_list_pending(args.get("limit", 20))
        elif name == "cross_check_outage_and_thermal":
            out = tool_cross_check(args["lat"], args["lng"], args.get("radius_km", 120.0))
        elif name == "verify_raw_event":
            out = tool_verify_raw(args["event_id"], args["status"], args["note"])
        elif name in ("rebuild_pointcloud_and_publish", "trigger_atomic_export"):
            out = tool_rebuild_and_publish(args.get("mode", "check"))
        else:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {"code": -32601, "message": f"Unknown tool: {name}"},
            }
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {"content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False, indent=2)}]},
        }
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Unsupported method: {method}"}}


def main() -> int:
    for line in sys.stdin:
        raw = line.strip()
        if not raw:
            continue
        try:
            msg = json.loads(raw)
            resp = handle_rpc(msg)
            if resp is not None:
                sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
                sys.stdout.flush()
        except Exception as exc:
            sys.stdout.write(
                json.dumps({"jsonrpc": "2.0", "id": None, "error": {"code": -32603, "message": str(exc)}}) + "\n"
            )
            sys.stdout.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""
生命线 · Lifeline v5 核心 API 服务（FastAPI + psycopg3 + PostgreSQL 17 + SQLite GeoIP/GeoNames + OSM 街道路网路由）
仅监听本地 127.0.0.1:8090，由 Nginx /api/v1/ 反向代理，严禁暴露任何数据库凭证或外传用户定位。
"""

from __future__ import annotations

from collections import OrderedDict
import hashlib
import json
import os
import re
import subprocess
import threading
import time
import urllib.parse
import urllib.request
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
from typing import Any, Iterator

import psycopg
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response, StreamingResponse
from pydantic import BaseModel

try:
    from psycopg_pool import ConnectionPool  # type: ignore[import-not-found]
except Exception:
    ConnectionPool = None  # type: ignore[assignment,misc]

from build_geo_db import lookup_ip_v4, search_geonames
from osm_router import compute_street_safe_route, extract_nearby_osm_aid_pois


GEO_SQLITE_PATH = Path("/opt/silent-pulse/data/geo.sqlite")
ROAD_CACHE_DIR = Path("/opt/silent-pulse/data/road_tile_cache")
THUMB_CACHE_DIR = Path("/opt/silent-pulse/data/thumb_cache")
PANO_CACHE_DIR = Path("/opt/silent-pulse/data/pano_cache")
VIDEO_CACHE_DIR = Path("/opt/silent-pulse/data/video_cache")
SUBTITLES_CACHE_DIR = Path("/opt/silent-pulse/data/subtitles")

# 单核 VPS 并发防护护栏：防止高并发路网演算/转码拖垮同机共存服务
_ROUTE_SEM = threading.BoundedSemaphore(2)
_MEDIA_SEM = threading.BoundedSemaphore(3)
_TRANS_SEM = threading.BoundedSemaphore(3)

# 全球重点战区/大都市中英阿乌俄多语权威地名优先索引（彻底解决中文搜“加沙”误飞西藏“加沙曲”的重大错位）
CONFLICT_GAZETTEER: list[tuple[tuple[str, ...], dict[str, Any]]] = [
    (("加沙", "加沙地带", "gaza", "gaza strip", "غزة"), {"id": "gz-gaza-strip", "name": "加沙地带 / Gaza Strip", "subtitle": "Palestine · Gaza Governorate", "countryCode": "PS", "lat": 31.5017, "lng": 34.4668}),
    (("加沙城", "gaza city", "مدينة غزة"), {"id": "gz-gaza-city", "name": "加沙城 / Gaza City", "subtitle": "Palestine · Northern Gaza", "countryCode": "PS", "lat": 31.5142, "lng": 34.4519}),
    (("希法医院", "shifa", "al-shifa", "al shifa", "مستشفى الشفاء"), {"id": "gz-shifa", "name": "希法医院 / Al-Shifa Hospital", "subtitle": "Gaza City · Medical Center", "countryCode": "PS", "lat": 31.5240, "lng": 34.4420}),
    (("汗尤尼斯", "khan yunis", "khan younis", "خان يونس"), {"id": "gz-khanyunis", "name": "汗尤尼斯 / Khan Younis", "subtitle": "Southern Gaza Strip · PS", "countryCode": "PS", "lat": 31.3462, "lng": 34.3061}),
    (("拉法", "rafah", "رفح"), {"id": "gz-rafah", "name": "拉法 / Rafah", "subtitle": "Southern Gaza Border · PS", "countryCode": "PS", "lat": 31.2969, "lng": 34.2435}),
    (("代尔巴拉赫", "deir al-balah", "دير البلح"), {"id": "gz-deir", "name": "代尔巴拉赫 / Deir al-Balah", "subtitle": "Central Gaza · PS", "countryCode": "PS", "lat": 31.4190, "lng": 34.3520}),
    (("贾巴利亚", "jabalia", "جباليا"), {"id": "gz-jabalia", "name": "贾巴利亚 / Jabalia", "subtitle": "North Gaza · PS", "countryCode": "PS", "lat": 31.5281, "lng": 34.4834}),
    (("基辅", "kyiv", "kiev", "київ"), {"id": "gz-kyiv", "name": "基辅 / Kyiv", "subtitle": "Capital · Ukraine", "countryCode": "UA", "lat": 50.4501, "lng": 30.5234}),
    (("哈尔科夫", "kharkiv", "харків"), {"id": "gz-kharkiv", "name": "哈尔科夫 / Kharkiv", "subtitle": "Northeast Frontline · Ukraine", "countryCode": "UA", "lat": 49.9935, "lng": 36.2304}),
    (("马里乌波尔", "mariupol", "маріуполь", "nikulina"), {"id": "gz-mariupol", "name": "马里乌波尔 / Mariupol", "subtitle": "Donetsk Oblast · Ukraine", "countryCode": "UA", "lat": 47.0971, "lng": 37.5434}),
    (("赫尔松", "kherson", "херсон"), {"id": "gz-kherson", "name": "赫尔松 / Kherson", "subtitle": "Southern Frontline · Ukraine", "countryCode": "UA", "lat": 46.6354, "lng": 32.6169}),
    (("敖德萨", "odesa", "odessa", "одеса"), {"id": "gz-odesa", "name": "敖德萨 / Odesa", "subtitle": "Black Sea Port · Ukraine", "countryCode": "UA", "lat": 46.4825, "lng": 30.7233}),
    (("第聂伯", "dnipro", "дніпро"), {"id": "gz-dnipro", "name": "第聂伯罗 / Dnipro", "subtitle": "Dnipropetrovsk · Ukraine", "countryCode": "UA", "lat": 48.4647, "lng": 35.0462}),
    (("喀土穆", "khartoum", "الخرطوم"), {"id": "gz-khartoum", "name": "喀土穆 / Khartoum", "subtitle": "Sudan Tri-City Core", "countryCode": "SD", "lat": 15.5007, "lng": 32.5599}),
    (("恩图曼", "omdurman", "أم درمان"), {"id": "gz-omdurman", "name": "恩图曼 / Omdurman", "subtitle": "Sudan · Nile West Bank", "countryCode": "SD", "lat": 15.6445, "lng": 32.4777}),
    (("法希尔", "el fasher", "al fashir", "الفاشر"), {"id": "gz-elfasher", "name": "法希尔 / El Fasher", "subtitle": "North Darfur · Sudan", "countryCode": "SD", "lat": 13.6279, "lng": 25.3494}),
    (("大马士革", "damascus", "دمشق"), {"id": "gz-damascus", "name": "大马士革 / Damascus", "subtitle": "Syria", "countryCode": "SY", "lat": 33.5138, "lng": 36.2765}),
    (("阿勒颇", "aleppo", "حلب"), {"id": "gz-aleppo", "name": "阿勒颇 / Aleppo", "subtitle": "Northern Syria", "countryCode": "SY", "lat": 36.2021, "lng": 37.1343}),
    (("伊德利卜", "idlib", "إدلب"), {"id": "gz-idlib", "name": "伊德利卜 / Idlib", "subtitle": "NW Syria", "countryCode": "SY", "lat": 35.9306, "lng": 36.6339}),
    (("贝鲁特", "beirut", "بيروت"), {"id": "gz-beirut", "name": "贝鲁特 / Beirut", "subtitle": "Lebanon", "countryCode": "LB", "lat": 33.8938, "lng": 35.5018}),
    (("提尔", "tyre", "صور"), {"id": "gz-tyre", "name": "提尔 / Tyre", "subtitle": "South Lebanon", "countryCode": "LB", "lat": 33.2705, "lng": 35.2038}),
    (("纳巴蒂耶", "nabatieh", "النبطية"), {"id": "gz-nabatieh", "name": "纳巴蒂耶 / Nabatieh", "subtitle": "South Lebanon", "countryCode": "LB", "lat": 33.3779, "lng": 35.4836}),
    (("萨那", "sanaa", "sana'a", "صنعاء"), {"id": "gz-sanaa", "name": "萨那 / Sanaa", "subtitle": "Yemen", "countryCode": "YE", "lat": 15.3694, "lng": 44.1910}),
    (("荷台达", "hudaydah", "hodeidah", "الحديدة"), {"id": "gz-hudaydah", "name": "荷台达 / Hudaydah", "subtitle": "Red Sea Coast · Yemen", "countryCode": "YE", "lat": 14.7978, "lng": 42.9545}),
    (("亚丁", "aden", "عدن"), {"id": "gz-aden", "name": "亚丁 / Aden", "subtitle": "Southern Yemen", "countryCode": "YE", "lat": 12.7855, "lng": 45.0187}),
    (("曼德勒", "mandalay", "မန္တလေး"), {"id": "gz-mandalay", "name": "曼德勒 / Mandalay", "subtitle": "Myanmar", "countryCode": "MM", "lat": 21.9588, "lng": 96.0891}),
    (("仰光", "yangon", "rangoon", "ရန်ကုန်"), {"id": "gz-yangon", "name": "仰光 / Yangon", "subtitle": "Myanmar", "countryCode": "MM", "lat": 16.8409, "lng": 96.1735}),
    (("实皆", "sagaing", "စစ်ကိုင်း"), {"id": "gz-sagaing", "name": "实皆 / Sagaing", "subtitle": "Central Myanmar", "countryCode": "MM", "lat": 21.8787, "lng": 95.9797}),
    (("太子港", "port-au-prince", "port au prince"), {"id": "gz-pap", "name": "太子港 / Port-au-Prince", "subtitle": "Ouest · Haiti", "countryCode": "HT", "lat": 18.5944, "lng": -72.3074}),
    (("戈马", "goma"), {"id": "gz-goma", "name": "戈马 / Goma", "subtitle": "North Kivu · DR Congo", "countryCode": "CD", "lat": -1.6585, "lng": 29.2205}),
    (("巴马科", "bamako"), {"id": "gz-bamako", "name": "巴马科 / Bamako", "subtitle": "Mali", "countryCode": "ML", "lat": 12.6392, "lng": -8.0029}),
    (("摩加迪沙", "mogadishu", "مقديشو"), {"id": "gz-mogadishu", "name": "摩加迪沙 / Mogadishu", "subtitle": "Banadir · Somalia", "countryCode": "SO", "lat": 2.0469, "lng": 45.3182}),
    (("默克莱", "mekelle"), {"id": "gz-mekelle", "name": "默克莱 / Mekelle", "subtitle": "Tigray · Ethiopia", "countryCode": "ET", "lat": 13.4967, "lng": 39.4753}),
    (("耶路撒冷", "jerusalem", "القدس"), {"id": "gz-jerusalem", "name": "耶路撒冷 / Jerusalem", "subtitle": "Levant", "countryCode": "PS", "lat": 31.7683, "lng": 35.2137}),
    (("马拉喀什", "marrakech"), {"id": "gz-marrakech", "name": "马拉喀什 / Marrakech", "subtitle": "Morocco", "countryCode": "MA", "lat": 31.6295, "lng": -7.9811}),
]

MYMEMORY_LANG_MAP = {
    "zh": "zh-CN",
    "zh-TW": "zh-TW",
    "en": "en",
    "ar": "ar",
    "uk": "uk",
    "ru": "ru",
    "fr": "fr",
    "es": "es",
    "my": "my",
}

VTT_TIMESTAMP_RE = re.compile(
    r"(?:(\d{2}):)?(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(?:(\d{2}):)?(\d{2}):(\d{2})[.,](\d{3})"
)


def load_env(env_path: Path = Path("/opt/silent-pulse/.env")) -> dict[str, str]:
    vals: dict[str, str] = {}
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            s = line.strip()
            if not s or s.startswith("#") or "=" not in s:
                continue
            k, v = s.split("=", 1)
            vals[k.strip()] = v.strip().strip('"').strip("'")
    for key in ("PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"):
        if os.environ.get(key):
            vals[key] = os.environ[key]
    return vals


ENV = load_env()


def get_dsn() -> str:
    return (
        f"host={ENV.get('PGHOST', '127.0.0.1')} "
        f"port={ENV.get('PGPORT', '5432')} "
        f"dbname={ENV.get('PGDATABASE', 'silent_pulse')} "
        f"user={ENV.get('PGUSER', 'silent_pulse_user')} "
        f"password={ENV.get('PGPASSWORD', '')}"
    )


_DB_POOL: Any = None
_THREAD_LOCAL = threading.local()
_CACHE_LOCK = threading.Lock()
_STATS_CACHE: dict[str, Any] = {"ts": 0.0, "payload": None}
_VIEWPORT_CACHE: "OrderedDict[tuple[Any, ...], tuple[float, dict[str, Any]]]" = OrderedDict()
_VIEWPORT_CACHE_MAX = 180
_VIEWPORT_CACHE_TTL = 20.0
_STATS_CACHE_TTL = 60.0


@contextmanager
def get_db_conn(timeout: int = 5) -> Iterator[psycopg.Connection[Any]]:
    """统一数据库连接管理：优先使用 psycopg_pool 连接池，无池依赖时使用线程内长连接复用并自动重连"""
    if _DB_POOL is not None:
        with _DB_POOL.connection(timeout=timeout) as conn:
            yield conn
        return

    conn = getattr(_THREAD_LOCAL, "pg_conn", None)
    if conn is None or getattr(conn, "closed", True):
        conn = psycopg.connect(get_dsn(), connect_timeout=timeout)
        _THREAD_LOCAL.pg_conn = conn
    try:
        yield conn
        if not getattr(conn, "closed", True):
            conn.commit()
    except Exception:
        try:
            if not getattr(conn, "closed", True):
                conn.rollback()
        except Exception:
            try:
                conn.close()
            except Exception:
                pass
            _THREAD_LOCAL.pg_conn = None
        raise


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _DB_POOL
    if ConnectionPool is not None:
        try:
            _DB_POOL = ConnectionPool(
                conninfo=get_dsn(),
                min_size=1,
                max_size=6,
                kwargs={"connect_timeout": 5},
                open=True,
            )
        except Exception:
            _DB_POOL = None
    try:
        yield
    finally:
        if _DB_POOL is not None:
            try:
                _DB_POOL.close()
            except Exception:
                pass
            _DB_POOL = None
        conn = getattr(_THREAD_LOCAL, "pg_conn", None)
        if conn is not None and not getattr(conn, "closed", True):
            try:
                conn.close()
            except Exception:
                pass
            _THREAD_LOCAL.pg_conn = None


app = FastAPI(title="Lifeline 生命线 Spatial, Geo & Translation API", version="5.0", lifespan=lifespan)


class RouteHazard(BaseModel):
    lat: float
    lng: float
    bufferKm: float = 1.6


class SafeRouteRequest(BaseModel):
    originLat: float
    originLng: float
    destLat: float
    destLng: float
    hazards: list[RouteHazard] = []


class TranslateItem(BaseModel):
    key: str
    text: str


class TranslateBatchRequest(BaseModel):
    targetLang: str
    texts: list[TranslateItem]


def _translate_single_cached(conn: psycopg.Connection[Any], text: str, target_lang: str) -> str:
    clean = (text or "").strip()
    if not clean or target_lang not in MYMEMORY_LANG_MAP:
        return clean
    if target_lang == "en" and all(ord(c) < 128 for c in clean[:60]):
        return clean

    thash = hashlib.sha256(clean.encode("utf-8")).hexdigest()[:32]
    with conn.cursor() as cur:
        cur.execute(
            "SELECT translated_text FROM dynamic_translations_cache WHERE text_hash = %s AND target_lang = %s;",
            (thash, target_lang),
        )
        row = cur.fetchone()
        if row and row[0]:
            return str(row[0])

    # 优先使用 clients5 dict-chrome-ex 免密接口，失败后再回退 gtx 与 MyMemory
    mm_target = MYMEMORY_LANG_MAP[target_lang]
    translated = clean
    src_g = "auto" if any(ord(c) > 127 for c in clean[:40]) else "en"
    try:
        cqs = urllib.parse.urlencode({"client": "dict-chrome-ex", "sl": src_g, "tl": mm_target, "q": clean[:900]})
        creq = urllib.request.Request(
            f"https://clients5.google.com/translate_a/t?{cqs}",
            headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"},
        )
        with urllib.request.urlopen(creq, timeout=4.0) as resp:
            pdata = json.loads(resp.read().decode("utf-8"))
            cand = ""
            if isinstance(pdata, list) and pdata:
                first = pdata[0]
                cand = str(first[0] if isinstance(first, list) and first else first).strip()
            if cand and cand != clean:
                translated = cand
    except Exception:
        pass

    if translated == clean:
        try:
            gqs = urllib.parse.urlencode({"client": "gtx", "sl": src_g, "tl": mm_target, "dt": "t", "q": clean[:900]})
            greq = urllib.request.Request(
                f"https://translate.googleapis.com/translate_a/single?{gqs}",
                headers={"User-Agent": "Mozilla/5.0"},
            )
            with urllib.request.urlopen(greq, timeout=3.5) as resp:
                pdata = json.loads(resp.read().decode("utf-8"))
                segs = pdata[0] if isinstance(pdata, list) and pdata else []
                cand = "".join(str(s[0]) for s in segs if isinstance(s, list) and s and s[0]).strip()
                if cand and cand != clean:
                    translated = cand
        except Exception:
            pass

    if translated == clean:
        try:
            src_lang = "Autodetect" if any(ord(c) > 127 for c in clean[:40]) else "en"
            qs = urllib.parse.urlencode({"q": clean[:480], "langpair": f"{src_lang}|{mm_target}"})
            req = urllib.request.Request(
                f"https://api.mymemory.translated.net/get?{qs}",
                headers={"User-Agent": "LifelineObservatory/5.2 (https://github.com/antigravity/lifeline)"},
            )
            with urllib.request.urlopen(req, timeout=3.5) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
                cand = str((payload.get("responseData") or {}).get("translatedText") or "").strip()
                if cand and "MYMEMORY WARNING" not in cand.upper():
                    translated = cand
        except Exception:
            pass

    if translated != clean:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO dynamic_translations_cache (text_hash, target_lang, translated_text)
                VALUES (%s, %s, %s)
                ON CONFLICT (text_hash, target_lang) DO NOTHING;
                """,
                (thash, target_lang, translated),
            )
        conn.commit()
    return translated


def _parse_vtt_cues(vtt_text: str) -> list[dict[str, Any]]:
    lines = [l.rstrip("\r") for l in (vtt_text or "").splitlines()]
    cues: list[dict[str, Any]] = []
    i = 0
    while i < len(lines):
        m = VTT_TIMESTAMP_RE.search(lines[i])
        if m:
            sh = int(m.group(1) or 0)
            sm, ss, sms = int(m.group(2)), int(m.group(3)), int(m.group(4))
            eh = int(m.group(5) or 0)
            em, es, ems = int(m.group(6)), int(m.group(7)), int(m.group(8))
            start_sec = sh * 3600 + sm * 60 + ss + sms / 1000.0
            end_sec = eh * 3600 + em * 60 + es + ems / 1000.0
            i += 1
            txt_lines: list[str] = []
            while i < len(lines) and lines[i].strip():
                txt_lines.append(lines[i].strip())
                i += 1
            text_val = " ".join(txt_lines).strip()
            if text_val:
                cues.append(
                    {
                        "startSec": round(start_sec, 2),
                        "endSec": round(end_sec, 2),
                        "text": text_val,
                    }
                )
        i += 1
    return cues


def _fmt_vtt_ts(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000)))
    h = ms_total // 3_600_000
    rem = ms_total % 3_600_000
    m = rem // 60_000
    rem %= 60_000
    s = rem // 1000
    ms = rem % 1000
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"


def _build_vtt_from_cues(cues: list[dict[str, Any]]) -> str:
    out = ["WEBVTT", ""]
    for idx, c in enumerate(cues, 1):
        out.append(str(idx))
        out.append(f"{_fmt_vtt_ts(float(c['startSec']))} --> {_fmt_vtt_ts(float(c['endSec']))}")
        out.append(str(c["text"]))
        out.append("")
    return "\n".join(out)


@app.get("/api/v1/health")
def health() -> dict[str, Any]:
    geo_ready = GEO_SQLITE_PATH.exists()
    try:
        with get_db_conn(timeout=4) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT COUNT(*) FROM media_evidence
                    WHERE is_published = TRUE
                      AND media_type IN ('photo', 'video', 'pano_360')
                      AND COALESCE(NULLIF(media_url, ''), '') <> ''
                      AND COALESCE(NULLIF(thumb_url, ''), '') <> '';
                    """
                )
                total = int(cur.fetchone()[0])
                cur.execute("SELECT COUNT(DISTINCT media_id) FROM media_subtitles;")
                sub_cnt = int(cur.fetchone()[0])
        return {
            "ok": True,
            "brand": "Lifeline / 生命线",
            "version": "5.0",
            "totalPublished": total,
            "subtitledVideos": sub_cnt,
            "geoOfflineReady": geo_ready,
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:120], "geoOfflineReady": geo_ready}


@app.get("/api/v1/locate/ip")
def locate_by_ip(request: Request, probe_ip: str = Query("")) -> dict[str, Any]:
    """
    零第三方上报本机 GeoIP 毫秒级粗定位（任何国家/时间/HTTP/HTTPS 均可用）：
    绝不外传访问者 IP，直接使用本机 dbip-city-lite SQLite 库。
    """
    fwd = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    real_ip = request.headers.get("x-real-ip", "").strip()
    client_host = request.client.host if request.client else ""
    candidate = (probe_ip or real_ip or fwd or client_host).strip()

    hit = lookup_ip_v4(GEO_SQLITE_PATH, candidate) if candidate else None
    if hit:
        return {
            "ok": True,
            "method": "geoip_offline",
            "countryCode": hit["countryCode"],
            "region": hit["region"],
            "city": hit["city"],
            "lat": hit["lat"],
            "lng": hit["lng"],
            "accuracyKm": 12.0,
            "zeroUpload": True,
        }

    # 若访问经本地环回 (127.0.0.1) 或私网网关未带公网 IPv4，明确告知并给出安全默认锚点（绝不静默卡死）
    return {
        "ok": True,
        "method": "loopback_fallback",
        "countryCode": "PSE",
        "region": "Gaza Strip",
        "city": "Gaza",
        "lat": 31.5017,
        "lng": 34.4668,
        "accuracyKm": 25.0,
        "zeroUpload": True,
        "note": "Private/loopback connection detected; refine by place search or clicking map.",
    }


def _enforce_video_cache_budget(max_bytes: int = 550 * 1024 * 1024) -> None:
    """保持磁盘视频转码缓存不超过 550 MB，自动淘汰最旧访问文件"""
    try:
        files = sorted(VIDEO_CACHE_DIR.glob("*.mp4"), key=lambda p: p.stat().st_mtime)
        total = sum(p.stat().st_size for p in files)
        for p in files:
            if total <= max_bytes:
                break
            sz = p.stat().st_size
            p.unlink(missing_ok=True)
            total -= sz
    except Exception:
        pass


@app.get("/api/v1/geocode")
def geocode_global(
    q: str = Query(..., min_length=1, max_length=160),
    lang: str = Query("en"),
    limit: int = Query(8, ge=1, le=20),
) -> dict[str, Any]:
    """全球任意语言地点/街道/坐标实时检索：直接坐标 + 权威多语战区词典 + 离线 GeoNames + Photon OSM"""
    raw_q = q.strip()
    low_q = raw_q.lower()
    results: list[dict[str, Any]] = []

    # 1. 直接解析 "lat, lng" 文本或地图链接中的坐标
    coord_m = re.search(r"(-?\d{1,2}\.\d{3,8})\s*[,/\s@]\s*(-?\d{1,3}\.\d{3,8})", raw_q)
    if coord_m:
        clat = float(coord_m.group(1))
        clng = float(coord_m.group(2))
        if -85.0 <= clat <= 85.0 and -180.0 <= clng <= 180.0:
            results.append(
                {
                    "id": "parsed-coord",
                    "name": f"{clat:.5f}, {clng:.5f}",
                    "subtitle": "Direct Coordinate",
                    "countryCode": "",
                    "lat": round(clat, 5),
                    "lng": round(clng, 5),
                    "source": "Coordinate Parser",
                }
            )

    # 2. 权威战区/全球核心城市多语优先索引（确保中文搜“加沙/拉法/基辅”100% 精准排在首位）
    gaz_en_hints: list[str] = []
    for aliases, entry in CONFLICT_GAZETTEER:
        if any(a == low_q or low_q in a or a in low_q for a in aliases):
            results.append({**entry, "source": "Lifeline Gazetteer"})
            for a in aliases:
                if all(ord(c) < 128 for c in a):
                    gaz_en_hints.append(a)

    # 3. 若输入中文地名且词典未覆盖完整英文转写，快速通过离线缓存译为英文查全球库
    photon_queries = [raw_q]
    has_cjk = bool(re.search(r"[\u4e00-\u9fff]", raw_q))
    explicit_cn = bool(re.search(r"(中国|省|县|镇|村|西藏|新疆|北京|上海|广州|深圳|成都|南昌|香港|台北)", raw_q))
    if gaz_en_hints:
        photon_queries.append(gaz_en_hints[0])
    elif has_cjk and not explicit_cn:
        try:
            with get_db_conn(timeout=3) as conn:
                en_q = _translate_single_cached(conn, raw_q, "en")
            if en_q and en_q != raw_q and all(ord(c) < 128 for c in en_q):
                photon_queries.append(en_q)
        except Exception:
            pass

    # 4. 在线 Photon OSM 街道级全球地名解析（中文无中国限定时压低中国境内随机撞名河流优先级）
    photon_rows: list[dict[str, Any]] = []
    for pq in list(dict.fromkeys(photon_queries))[:2]:
        try:
            photon_lang = "en" if lang not in ("de", "fr", "en") else lang
            qs = urllib.parse.urlencode({"q": pq, "limit": min(8, max(limit, 6)), "lang": photon_lang})
            req = urllib.request.Request(
                f"https://photon.komoot.io/api/?{qs}",
                headers={"User-Agent": "Lifeline/5.1 (Humanitarian-Safe-Router)"},
            )
            with urllib.request.urlopen(req, timeout=3.5) as resp:
                pdata = json.loads(resp.read().decode("utf-8"))
                for idx, feat in enumerate(pdata.get("features") or []):
                    coords = (feat.get("geometry") or {}).get("coordinates") or []
                    if len(coords) < 2:
                        continue
                    props = feat.get("properties") or {}
                    cc = str(props.get("countrycode") or "").upper()
                    parts = [
                        props.get("name"),
                        props.get("street"),
                        props.get("district"),
                        props.get("city") or props.get("county"),
                        props.get("country"),
                    ]
                    clean_parts = [str(p) for p in parts if p]
                    title = clean_parts[0] if clean_parts else pq
                    subtitle = " · ".join(clean_parts[1:4]) if len(clean_parts) > 1 else str(props.get("osm_value") or "OSM Place")
                    plat, plng = round(float(coords[1]), 5), round(float(coords[0]), 5)
                    if any(abs(r["lat"] - plat) < 0.02 and abs(r["lng"] - plng) < 0.02 for r in results + photon_rows):
                        continue
                    photon_rows.append(
                        {
                            "id": f"osm-{props.get('osm_id', idx)}-{len(photon_rows)}",
                            "name": title,
                            "subtitle": subtitle,
                            "countryCode": cc,
                            "lat": plat,
                            "lng": plng,
                            "source": "OSM Photon",
                        }
                    )
        except Exception:
            pass

    if has_cjk and not explicit_cn:
        photon_rows.sort(key=lambda item: (1 if item.get("countryCode") == "CN" else 0))

    # 5. 离线 GeoNames 全球城市库瞬时补充与断网兜底
    for gq in list(dict.fromkeys(photon_queries)):
        for g in search_geonames(GEO_SQLITE_PATH, gq, limit=limit):
            if any(abs(r["lat"] - g["lat"]) < 0.04 and abs(r["lng"] - g["lng"]) < 0.04 for r in results):
                continue
            results.append(
                {
                    "id": g["id"],
                    "name": g["name"],
                    "subtitle": f"{g['asciiName']} · {g['countryCode']} (Pop {g['population']:,})",
                    "countryCode": g["countryCode"],
                    "lat": g["lat"],
                    "lng": g["lng"],
                    "source": g["source"],
                }
            )

    for pr in photon_rows:
        if not any(abs(r["lat"] - pr["lat"]) < 0.025 and abs(r["lng"] - pr["lng"]) < 0.025 for r in results):
            results.append(pr)

    return {"query": raw_q, "results": results[:limit]}


@app.get("/api/v1/aid/nearby")
def nearby_osm_aid_hubs(
    lat: float = Query(..., ge=-85.0, le=85.0),
    lng: float = Query(..., ge=-180.0, le=180.0),
    radiusKm: float = Query(12.0, ge=1.0, le=35.0),
) -> dict[str, Any]:
    """实时解析本地 OpenStreetMap 矢量层中起点周边的真实医院、诊所、避难所与急救点"""
    if not _ROUTE_SEM.acquire(timeout=4.0):
        return {"pois": [], "busy": True}
    try:
        pois = extract_nearby_osm_aid_pois(lat, lng, cache_dir=ROAD_CACHE_DIR, radius_km=radiusKm, limit=14)
        return {"origin": {"lat": round(lat, 5), "lng": round(lng, 5)}, "pois": pois}
    finally:
        _ROUTE_SEM.release()


@app.post("/api/v1/route/safe")
def route_safe(req: SafeRouteRequest) -> dict[str, Any]:
    """基于本地缓存 OpenFreeMap 街道网络与高危惩罚权重计算真正沿街道安全撤离路线"""
    if not _ROUTE_SEM.acquire(timeout=6.0):
        raise HTTPException(status_code=429, detail="Route solver busy; retry shortly")
    try:
        hazards = [{"lat": h.lat, "lng": h.lng, "bufferKm": h.bufferKm} for h in req.hazards]
        return compute_street_safe_route(
            req.originLat,
            req.originLng,
            req.destLat,
            req.destLng,
            hazards,
            cache_dir=ROAD_CACHE_DIR,
        )
    finally:
        _ROUTE_SEM.release()


@app.get("/api/v1/pointcloud/lookup")
def lookup_pointcloud_context(
    lat: float = Query(..., ge=-85.0, le=85.0),
    lng: float = Query(..., ge=-180.0, le=180.0),
) -> dict[str, Any]:
    """点击地图任意密集点云位置时，返回最近冲突案卷与周边真实媒体档案摘要（点云可查可溯源）"""
    try:
        with get_db_conn(timeout=4) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, media_type, title_zh, title_en, to_char(captured_at, 'YYYY-MM-DD'),
                           lat, lng,
                           ((lat - %s)*(lat - %s) + (lng - %s)*(lng - %s)) AS d2
                    FROM media_evidence
                    WHERE is_published = TRUE
                      AND lat BETWEEN %s AND %s
                      AND lng BETWEEN %s AND %s
                    ORDER BY d2 ASC
                    LIMIT 4;
                    """,
                    (lat, lat, lng, lng, lat - 0.18, lat + 0.18, lng - 0.20, lng + 0.20),
                )
                nearby_media = [
                    {
                        "id": r[0],
                        "mediaType": r[1],
                        "titleZh": r[2],
                        "titleEn": r[3],
                        "capturedAt": r[4],
                        "lat": round(float(r[5]), 5),
                        "lng": round(float(r[6]), 5),
                    }
                    for r in cur.fetchall()
                ]
        return {"lat": round(lat, 5), "lng": round(lng, 5), "nearbyMedia": nearby_media}
    except Exception:
        return {"lat": round(lat, 5), "lng": round(lng, 5), "nearbyMedia": []}


@app.get("/api/v1/media/stats")
def media_stats() -> dict[str, Any]:
    now = time.monotonic()
    with _CACHE_LOCK:
        cached = _STATS_CACHE.get("payload")
        if cached is not None and now - float(_STATS_CACHE.get("ts", 0.0)) < _STATS_CACHE_TTL:
            return cached

    with get_db_conn(timeout=5) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT media_type, COUNT(*)
                FROM media_evidence
                WHERE is_published = TRUE
                  AND media_type IN ('photo', 'video', 'pano_360')
                  AND COALESCE(NULLIF(media_url, ''), '') <> ''
                  AND COALESCE(NULLIF(thumb_url, ''), '') <> ''
                GROUP BY media_type;
                """
            )
            by_type = {row[0]: int(row[1]) for row in cur.fetchall()}

            cur.execute(
                """
                SELECT adm0_iso3, COUNT(*)
                FROM media_evidence
                WHERE is_published = TRUE
                  AND media_type IN ('photo', 'video', 'pano_360')
                  AND COALESCE(NULLIF(media_url, ''), '') <> ''
                  AND COALESCE(NULLIF(thumb_url, ''), '') <> ''
                GROUP BY adm0_iso3
                ORDER BY COUNT(*) DESC;
                """
            )
            by_country = [{"iso3": row[0], "count": int(row[1])} for row in cur.fetchall()]

            cur.execute(
                """
                SELECT to_char(MIN(captured_at), 'YYYY-MM-DD'), to_char(MAX(captured_at), 'YYYY-MM-DD')
                FROM media_evidence
                WHERE is_published = TRUE
                  AND media_type IN ('photo', 'video', 'pano_360')
                  AND COALESCE(NULLIF(media_url, ''), '') <> '';
                """
            )
            drow = cur.fetchone() or (None, None)

            cur.execute("SELECT COUNT(DISTINCT media_id) FROM media_subtitles;")
            subtitled_count = int(cur.fetchone()[0])

    total = sum(by_type.values())
    payload = {
        "totalCatalogCount": total,
        "byType": by_type,
        "byCountry": by_country,
        "dateBounds": {"minDate": drow[0] or "2014-01-01", "maxDate": drow[1] or "2026-12-03"},
        "subtitledVideoCount": subtitled_count,
    }
    with _CACHE_LOCK:
        _STATS_CACHE["ts"] = now
        _STATS_CACHE["payload"] = payload
    return payload


@app.get("/api/v1/media/viewport")
def media_viewport(
    west: float = Query(-180.0, ge=-180.0, le=180.0),
    south: float = Query(-85.0, ge=-90.0, le=90.0),
    east: float = Query(180.0, ge=-180.0, le=180.0),
    north: float = Query(85.0, ge=-90.0, le=90.0),
    zoom: float = Query(2.5, ge=0.0, le=22.0),
    media_type: str = Query("ALL"),
    from_date: str = Query(""),
    to_date: str = Query(""),
    lang: str = Query("zh"),
) -> JSONResponse:
    """按屏幕视野 BBOX + 时间拉动窗（from_date ~ to_date）全时空懒加载实拍证据"""
    w = min(west, east)
    e = max(west, east)
    s = min(south, north)
    n = max(south, north)

    allowed_types = ("photo", "video", "pano_360")
    where_clauses = [
        "is_published = TRUE",
        "media_type IN ('photo', 'video', 'pano_360')",
        "COALESCE(NULLIF(media_url, ''), '') <> ''",
        "COALESCE(NULLIF(thumb_url, ''), '') <> ''",
        "lat BETWEEN %s AND %s",
        "lng BETWEEN %s AND %s",
    ]
    params: list[Any] = [s, n, w, e]

    if media_type in allowed_types:
        where_clauses.append("media_type = %s")
        params.append(media_type)
    if re.match(r"^\d{4}-\d{2}-\d{2}$", from_date):
        where_clauses.append("captured_at >= %s::date")
        params.append(from_date)
    if re.match(r"^\d{4}-\d{2}-\d{2}$", to_date):
        where_clauses.append("captured_at <= %s::date")
        params.append(to_date)

    where_sql = " AND ".join(where_clauses)
    cache_key = (
        round(w, 2),
        round(s, 2),
        round(e, 2),
        round(n, 2),
        round(zoom * 2.0) / 2.0,
        media_type,
        from_date,
        to_date,
        lang,
    )
    now_vp = time.monotonic()
    with _CACHE_LOCK:
        vp_hit = _VIEWPORT_CACHE.get(cache_key)
        if vp_hit is not None and now_vp - vp_hit[0] < _VIEWPORT_CACHE_TTL:
            _VIEWPORT_CACHE.move_to_end(cache_key)
            return JSONResponse(vp_hit[1], headers={"Cache-Control": "public, max-age=15", "X-Lifeline-Cache": "HIT"})

    cached_total_catalog: int | None = None
    with _CACHE_LOCK:
        st_payload = _STATS_CACHE.get("payload")
        if st_payload is not None and now_vp - float(_STATS_CACHE.get("ts", 0.0)) < _STATS_CACHE_TTL:
            cached_total_catalog = int(st_payload.get("totalCatalogCount", 0))

    with get_db_conn(timeout=6) as conn:
        with conn.cursor() as cur:
            cur.execute(f"SELECT COUNT(*) FROM media_evidence WHERE {where_sql};", params)
            total_in_viewport = int(cur.fetchone()[0])

            if cached_total_catalog is not None:
                total_catalog = cached_total_catalog
            else:
                cur.execute(
                    """
                    SELECT COUNT(*) FROM media_evidence
                    WHERE is_published = TRUE
                      AND media_type IN ('photo', 'video', 'pano_360')
                      AND COALESCE(NULLIF(media_url, ''), '') <> ''
                      AND COALESCE(NULLIF(thumb_url, ''), '') <> '';
                    """
                )
                total_catalog = int(cur.fetchone()[0])

            # 当处于广域缩放层级或视口点较多时，进行 SQL 网格聚合并额外透出高价值照片/视频标牌
            if zoom < 9.5 or total_in_viewport > 450:
                if zoom < 3.5:
                    cell = 6.0
                elif zoom < 6.0:
                    cell = 2.0
                elif zoom < 8.5:
                    cell = 0.55
                elif zoom < 11.0:
                    cell = 0.12
                else:
                    cell = max(0.008, 0.45 / (2.0 ** max(1.0, zoom - 9.0)))

                cur.execute(
                    f"""
                    SELECT
                      FLOOR(lat / %s)::bigint AS gy,
                      FLOOR(lng / %s)::bigint AS gx,
                      AVG(lat) AS clat,
                      AVG(lng) AS clng,
                      COUNT(*) AS cnt,
                      SUM(CASE WHEN media_type = 'photo' THEN 1 ELSE 0 END) AS p_cnt,
                      SUM(CASE WHEN media_type = 'video' THEN 1 ELSE 0 END) AS v_cnt,
                      SUM(CASE WHEN media_type = 'pano_360' THEN 1 ELSE 0 END) AS p360_cnt,
                      SUM(CASE WHEN media_type = 'orbit_3d' THEN 1 ELSE 0 END) AS o_cnt,
                      (ARRAY_AGG(title_zh ORDER BY CASE media_type WHEN 'video' THEN 0 WHEN 'pano_360' THEN 1 ELSE 2 END, captured_at DESC, id))[1] AS top_zh,
                      (ARRAY_AGG(title_en ORDER BY CASE media_type WHEN 'video' THEN 0 WHEN 'pano_360' THEN 1 ELSE 2 END, captured_at DESC, id))[1] AS top_en,
                      (ARRAY_AGG(NULLIF(thumb_url, '') ORDER BY CASE media_type WHEN 'video' THEN 0 WHEN 'pano_360' THEN 1 ELSE 2 END, captured_at DESC, id))[1] AS top_thumb,
                      (ARRAY_AGG(translations ORDER BY CASE media_type WHEN 'video' THEN 0 WHEN 'pano_360' THEN 1 ELSE 2 END, captured_at DESC, id))[1] AS top_tr,
                      to_char(MAX(captured_at), 'YYYY-MM-DD') AS latest_dt
                    FROM media_evidence
                    WHERE {where_sql}
                    GROUP BY gy, gx
                    ORDER BY (SUM(CASE WHEN media_type IN ('video','photo','pano_360') THEN 5 ELSE 1 END)) DESC, cnt DESC
                    LIMIT 220;
                    """,
                    [cell, cell, *params],
                )
                clusters = []
                for row in cur.fetchall():
                    top_zh_raw = str(row[9] or "")
                    top_en_raw = str(row[10] or "")
                    top_tr = row[12] if isinstance(row[12], dict) else {}
                    tr_slot = top_tr.get(lang) or top_tr.get("zh" if lang.startswith("zh") else "en") or {}
                    clusters.append(
                        {
                            "clusterId": f"c_{row[0]}_{row[1]}",
                            "lat": round(float(row[2]), 5),
                            "lng": round(float(row[3]), 5),
                            "count": int(row[4]),
                            "photoCount": int(row[5]),
                            "videoCount": int(row[6]),
                            "panoCount": int(row[7]),
                            "orbitCount": int(row[8]),
                            "topTitleZh": str((tr_slot.get("title") if lang == "zh" else None) or top_zh_raw),
                            "topTitleEn": top_en_raw,
                            "topTitle": str(tr_slot.get("title") or (top_zh_raw if lang == "zh" else top_en_raw)),
                            "topThumbUrl": str(row[11] or ""),
                            "latestDate": str(row[13] or ""),
                        }
                    )

                # 在任何缩放层级下均透出一批代表性实拍照片/视频/360°锚点，保证默认直显即可点看实拍！
                pin_limit = 36 if zoom < 5.5 else 90
                cur.execute(
                    f"""
                    SELECT
                      id, adm0_iso3, conflict_event_id, media_type,
                      title_zh, title_en, summary_zh, summary_en,
                      lat, lng, to_char(captured_at, 'YYYY-MM-DD'),
                      source_name, source_url, license, thumb_url, media_url,
                      prewar_compare_url, verification_tier, graphic_warning,
                      is_active_shelter_redacted, damage_grade, translations, subtitles
                    FROM media_evidence
                    WHERE {where_sql}
                      AND media_type IN ('video', 'pano_360', 'photo')
                    ORDER BY
                      CASE media_type WHEN 'video' THEN 0 WHEN 'pano_360' THEN 1 ELSE 2 END,
                      CASE WHEN source_name LIKE 'Wikimedia%%' THEN 0 ELSE 1 END,
                      captured_at DESC
                    LIMIT %s;
                    """,
                    [*params, pin_limit],
                )
                priority_items = [_row_to_item(r, lang) for r in cur.fetchall()]
                res_obj = {
                    "mode": "clusters",
                    "totalInViewport": total_in_viewport,
                    "totalCatalogCount": total_catalog,
                    "clusters": clusters,
                    "items": priority_items,
                }
                with _CACHE_LOCK:
                    _VIEWPORT_CACHE[cache_key] = (now_vp, res_obj)
                    _VIEWPORT_CACHE.move_to_end(cache_key)
                    while len(_VIEWPORT_CACHE) > _VIEWPORT_CACHE_MAX:
                        _VIEWPORT_CACHE.popitem(last=False)

                return JSONResponse(
                    res_obj,
                    headers={"Cache-Control": "public, max-age=15", "X-Lifeline-Cache": "MISS"},
                )

            cur.execute(
                f"""
                SELECT
                  id, adm0_iso3, conflict_event_id, media_type,
                  title_zh, title_en, summary_zh, summary_en,
                  lat, lng, to_char(captured_at, 'YYYY-MM-DD'),
                  source_name, source_url, license, thumb_url, media_url,
                  prewar_compare_url, verification_tier, graphic_warning,
                  is_active_shelter_redacted, damage_grade, translations, subtitles
                FROM media_evidence
                WHERE {where_sql}
                ORDER BY
                  CASE media_type WHEN 'video' THEN 0 WHEN 'pano_360' THEN 1 ELSE 2 END,
                  CASE WHEN source_name LIKE 'Wikimedia%%' THEN 0 ELSE 1 END,
                  captured_at DESC
                LIMIT 300;
                """,
                params,
            )
            items = [_row_to_item(r, lang) for r in cur.fetchall()]
            res_obj = {
                "mode": "points",
                "totalInViewport": total_in_viewport,
                "totalCatalogCount": total_catalog,
                "clusters": [],
                "items": items,
            }
            with _CACHE_LOCK:
                _VIEWPORT_CACHE[cache_key] = (now_vp, res_obj)
                _VIEWPORT_CACHE.move_to_end(cache_key)
                while len(_VIEWPORT_CACHE) > _VIEWPORT_CACHE_MAX:
                    _VIEWPORT_CACHE.popitem(last=False)
            return JSONResponse(
                res_obj,
                headers={"Cache-Control": "public, max-age=15", "X-Lifeline-Cache": "MISS"},
            )


@app.get("/api/v1/media/{media_id}/subtitles")
def get_media_subtitles(media_id: str, lang: str = Query("zh")) -> JSONResponse:
    """获取或按需实时翻译视频双语字幕轨（原文 + 目标语言同步对齐）"""
    target_lang = lang if lang in MYMEMORY_LANG_MAP else "zh"
    with get_db_conn(timeout=6) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT lang_code, label, is_original, vtt_text
                FROM media_subtitles
                WHERE media_id = %s
                ORDER BY is_original DESC, lang_code ASC;
                """,
                (media_id,),
            )
            rows = cur.fetchall()

            cur.execute(
                "SELECT title_en, summary_en, captured_at FROM media_evidence WHERE id = %s;",
                (media_id,),
            )
            media_meta = cur.fetchone()

        by_lang = {
            r[0]: {"lang": r[0], "label": r[1], "isOriginal": bool(r[2]), "vttText": r[3]}
            for r in rows
        }

        # 找到原文字幕轨（或生成标准上下文语音说明轨）
        orig_entry = next((v for v in by_lang.values() if v["isOriginal"]), None) or by_lang.get("en")
        if orig_entry is None and media_meta:
            fallback_text = f"{media_meta[0]}. {media_meta[1]}"
            orig_cues = [{"startSec": 0.0, "endSec": 8.0, "text": fallback_text[:180]}]
            orig_vtt = _build_vtt_from_cues(orig_cues)
            orig_entry = {"lang": "orig", "label": "Context / Field Audio", "isOriginal": True, "vttText": orig_vtt}

        if orig_entry and target_lang not in by_lang:
            orig_cues = _parse_vtt_cues(orig_entry["vttText"])
            trans_cues: list[dict[str, Any]] = []
            for cue in orig_cues[:40]:
                tr_txt = _translate_single_cached(conn, cue["text"], target_lang)
                trans_cues.append(
                    {
                        "startSec": cue["startSec"],
                        "endSec": cue["endSec"],
                        "text": tr_txt,
                    }
                )
            trans_vtt = _build_vtt_from_cues(trans_cues)
            label_name = MYMEMORY_LANG_MAP.get(target_lang, target_lang)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO media_subtitles (media_id, lang_code, label, is_original, vtt_text)
                    VALUES (%s, %s, %s, FALSE, %s)
                    ON CONFLICT (media_id, lang_code) DO UPDATE SET vtt_text = EXCLUDED.vtt_text, updated_at = NOW();
                    """,
                    (media_id, target_lang, label_name, trans_vtt),
                )
            conn.commit()
            try:
                safe_mid = re.sub(r"[^a-zA-Z0-9._-]", "_", media_id)[:96]
                d_vtt = SUBTITLES_CACHE_DIR / safe_mid / f"{target_lang}.vtt"
                d_vtt.parent.mkdir(parents=True, exist_ok=True)
                d_vtt.write_text(trans_vtt, encoding="utf-8")
            except Exception:
                pass
            by_lang[target_lang] = {
                "lang": target_lang,
                "label": label_name,
                "isOriginal": False,
                "vttText": trans_vtt,
            }

        orig_cues = _parse_vtt_cues(orig_entry["vttText"]) if orig_entry else []
        tgt_cues = _parse_vtt_cues((by_lang.get(target_lang) or orig_entry or {}).get("vttText", ""))
        orig_raw_vtt = orig_entry.get("vttText", "") if orig_entry else ""
        has_speech_asr = not bool(
            re.search(
                r"(No spoken|Ambient Field|Без усного|Environmental audio|无口播|无旁白|Context / Field Audio)",
                orig_raw_vtt,
                re.IGNORECASE,
            )
        ) and len(orig_cues) > 0
        bilingual_cues = []
        for i, oc in enumerate(orig_cues):
            tc = tgt_cues[i] if i < len(tgt_cues) else oc
            bilingual_cues.append(
                {
                    "startSec": oc["startSec"],
                    "endSec": oc["endSec"],
                    "origText": oc["text"],
                    "translatedText": tc["text"],
                }
            )

        tracks = [
            {
                "lang": k,
                "label": v["label"],
                "isOriginal": v["isOriginal"],
                "vttUrl": f"./api/v1/media/{media_id}/subtitle/{k}.vtt",
            }
            for k, v in by_lang.items()
        ]
        return JSONResponse(
            {
                "mediaId": media_id,
                "targetLang": target_lang,
                "hasSpeechAsr": has_speech_asr,
                "tracks": tracks,
                "cues": bilingual_cues,
            }
        )


@app.get("/api/v1/media/{media_id}/subtitle/{lang_code}.vtt")
def get_subtitle_vtt(media_id: str, lang_code: str) -> Response:
    safe_id = re.sub(r"[^a-zA-Z0-9._-]", "_", media_id)[:96]
    safe_lang = re.sub(r"[^a-zA-Z0-9-]", "", lang_code)[:12] or "en"
    disk_vtt = SUBTITLES_CACHE_DIR / safe_id / f"{safe_lang}.vtt"
    if disk_vtt.exists() and disk_vtt.stat().st_size > 10:
        return FileResponse(disk_vtt, media_type="text/vtt; charset=utf-8", headers={"Cache-Control": "public, max-age=86400"})
    with get_db_conn(timeout=4) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT vtt_text FROM media_subtitles WHERE media_id = %s AND lang_code = %s;",
                (media_id, lang_code),
            )
            row = cur.fetchone()
    body = row[0] if row else "WEBVTT\n\n"
    if row and row[0]:
        try:
            disk_vtt.parent.mkdir(parents=True, exist_ok=True)
            disk_vtt.write_text(str(row[0]), encoding="utf-8")
        except Exception:
            pass
    return PlainTextResponse(body, media_type="text/vtt; charset=utf-8")


@app.get("/api/v1/media/thumb/{media_id}.webp")
def get_cached_micro_thumb(media_id: str) -> Response:
    """同源 120×120 WebP 微型图钉缩略图缓存代理（零 CORS + 秒开 + 消除 Wikimedia 429）"""
    safe_id = re.sub(r"[^a-zA-Z0-9._-]", "_", media_id)[:96]
    THUMB_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    webp_path = THUMB_CACHE_DIR / f"{safe_id}.webp"
    jpg_path = THUMB_CACHE_DIR / f"{safe_id}.jpg"
    if webp_path.exists() and webp_path.stat().st_size > 80:
        return FileResponse(
            webp_path,
            media_type="image/webp",
            headers={"Cache-Control": "public, max-age=604800, immutable"},
        )
    if jpg_path.exists() and jpg_path.stat().st_size > 80:
        return FileResponse(
            jpg_path,
            media_type="image/jpeg",
            headers={"Cache-Control": "public, max-age=604800, immutable"},
        )

    with get_db_conn(timeout=4) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT thumb_url, media_url FROM media_evidence WHERE id = %s;", (media_id,))
            row = cur.fetchone()
    if not row or not (row[0] or row[1]):
        raise HTTPException(status_code=404, detail="Media not found")

    src_url = str(row[0] or row[1])
    fallback_url = str(row[1] or row[0])
    if not _MEDIA_SEM.acquire(timeout=6.0):
        raise HTTPException(status_code=429, detail="Thumb proxy busy")
    try:
        raw_bytes = b""
        ctype = "image/jpeg"
        candidates = [u for u in (src_url, fallback_url) if u]
        last_exc: Exception | None = None
        for cand_url in candidates:
            for attempt in range(2):
                try:
                    req = urllib.request.Request(
                        cand_url,
                        headers={
                            "User-Agent": "LifelineObservatory/5.3 (https://github.com/antigravity/lifeline; humanitarian@lifeline-observatory.org)"
                        },
                    )
                    with urllib.request.urlopen(req, timeout=8.0) as resp:
                        raw_bytes = resp.read(5 * 1024 * 1024)
                        ctype = resp.headers.get("Content-Type", "image/jpeg")
                    if raw_bytes:
                        break
                except Exception as exc:
                    last_exc = exc
                    time.sleep(0.25 * (attempt + 1))
            if raw_bytes:
                break
        if not raw_bytes:
            raise last_exc or RuntimeError("Empty upstream payload")

        tmp_in = THUMB_CACHE_DIR / f".{safe_id}.src"
        tmp_webp = THUMB_CACHE_DIR / f".{safe_id}.webp.tmp"
        tmp_jpg = THUMB_CACHE_DIR / f".{safe_id}.jpg.tmp"
        tmp_in.write_bytes(raw_bytes)
        try:
            proc_w = subprocess.run(
                [
                    "ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp_in),
                    "-vf", "scale=120:120:force_original_aspect_ratio=increase,crop=120:120",
                    "-c:v", "libwebp", "-q:v", "80", str(tmp_webp),
                ],
                capture_output=True,
                timeout=6,
            )
            if proc_w.returncode == 0 and tmp_webp.exists() and tmp_webp.stat().st_size > 80:
                tmp_webp.replace(webp_path)
                return FileResponse(webp_path, media_type="image/webp", headers={"Cache-Control": "public, max-age=604800, immutable"})

            proc_j = subprocess.run(
                [
                    "ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp_in),
                    "-vf", "scale=120:120:force_original_aspect_ratio=increase,crop=120:120",
                    "-q:v", "6", "-f", "image2", str(tmp_jpg),
                ],
                capture_output=True,
                timeout=6,
            )
            if proc_j.returncode == 0 and tmp_jpg.exists() and tmp_jpg.stat().st_size > 80:
                tmp_jpg.replace(jpg_path)
                return FileResponse(jpg_path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=604800, immutable"})
        finally:
            tmp_in.unlink(missing_ok=True)
            tmp_webp.unlink(missing_ok=True)
            tmp_jpg.unlink(missing_ok=True)

        return Response(content=raw_bytes, media_type=ctype, headers={"Cache-Control": "public, max-age=86400"})
    except Exception:
        raise HTTPException(status_code=502, detail="Upstream thumb unavailable")
    finally:
        _MEDIA_SEM.release()


@app.get("/api/v1/media/pano/{media_id}")
def get_cached_pano(media_id: str) -> Response:
    """同源 360° 等距柱状全景代理（避免 WebGL 纹理跨域污染 CORS 报错）"""
    safe_id = re.sub(r"[^a-zA-Z0-9._-]", "_", media_id)[:96]
    PANO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    for ext in ("jpg", "png", "webp"):
        p = PANO_CACHE_DIR / f"{safe_id}.{ext}"
        if p.exists() and p.stat().st_size > 200:
            return FileResponse(
                p,
                media_type=f"image/{'jpeg' if ext == 'jpg' else ext}",
                headers={"Cache-Control": "public, max-age=604800"},
            )

    with get_db_conn(timeout=4) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT media_url, thumb_url FROM media_evidence WHERE id = %s;", (media_id,))
            row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Panorama not found")
    src_url = str(row[0] or row[1])
    if not _MEDIA_SEM.acquire(timeout=5.0):
        raise HTTPException(status_code=429, detail="Pano proxy busy")
    try:
        req = urllib.request.Request(src_url, headers={"User-Agent": "Lifeline/5.1"})
        with urllib.request.urlopen(req, timeout=12.0) as resp:
            data = resp.read(12 * 1024 * 1024)
            ctype = resp.headers.get("Content-Type", "image/jpeg")
        ext = "png" if "png" in ctype else "webp" if "webp" in ctype else "jpg"
        (PANO_CACHE_DIR / f"{safe_id}.{ext}").write_bytes(data)
        return Response(content=data, media_type=ctype, headers={"Cache-Control": "public, max-age=604800"})
    except Exception:
        raise HTTPException(status_code=502, detail="Upstream pano unavailable")
    finally:
        _MEDIA_SEM.release()


def _serve_mp4_with_range(mp4_path: Path, request: Request) -> Response:
    """原生支持 Nginx X-Accel 零拷贝或标准 HTTP 206 Partial Content 分片拖放视频流"""
    if request.headers.get("x-accel-ready") == "1" or os.environ.get("LIFELINE_X_ACCEL_VIDEO") == "1":
        return Response(
            status_code=200,
            headers={
                "X-Accel-Redirect": f"/_internal_video/{mp4_path.name}",
                "Content-Type": "video/mp4",
                "Accept-Ranges": "bytes",
                "Cache-Control": "public, max-age=604800",
            },
        )

    file_size = mp4_path.stat().st_size
    range_hdr = (request.headers.get("range") or "").strip()
    if not range_hdr:
        return FileResponse(
            mp4_path,
            media_type="video/mp4",
            headers={"Accept-Ranges": "bytes", "Cache-Control": "public, max-age=604800"},
        )

    m = re.match(r"bytes=(\d*)-(\d*)$", range_hdr, re.IGNORECASE)
    if not m or file_size <= 0:
        return Response(
            status_code=416,
            headers={"Content-Range": f"bytes */{file_size}", "Accept-Ranges": "bytes"},
        )

    start_s, end_s = m.group(1), m.group(2)
    if start_s == "" and end_s == "":
        return Response(
            status_code=416,
            headers={"Content-Range": f"bytes */{file_size}", "Accept-Ranges": "bytes"},
        )

    if start_s == "":
        suffix_len = int(end_s)
        start = max(0, file_size - suffix_len)
        end = file_size - 1
    else:
        start = int(start_s)
        if end_s:
            end = min(file_size - 1, int(end_s))
        else:
            # 未显式指定右边界（如 Safari bytes=0-）按 1MB 块级切分，防止弱网一口气阻塞
            end = min(file_size - 1, start + 1024 * 1024 - 1)

    if start > end or start >= file_size:
        return Response(
            status_code=416,
            headers={"Content-Range": f"bytes */{file_size}", "Accept-Ranges": "bytes"},
        )

    content_len = end - start + 1

    def _iter_slice(path: Path, s_pos: int, total_len: int) -> Iterator[bytes]:
        with open(path, "rb") as fh:
            fh.seek(s_pos)
            rem = total_len
            while rem > 0:
                chunk = fh.read(min(262144, rem))
                if not chunk:
                    break
                rem -= len(chunk)
                yield chunk

    return StreamingResponse(
        _iter_slice(mp4_path, start, content_len),
        status_code=206,
        media_type="video/mp4",
        headers={
            "Content-Range": f"bytes {start}-{end}/{file_size}",
            "Accept-Ranges": "bytes",
            "Content-Length": str(content_len),
            "Cache-Control": "public, max-age=604800",
        },
    )


@app.get("/api/v1/media/video/{media_id}.mp4")
def get_compatible_mp4_video(media_id: str, request: Request) -> Response:
    """按需将 Wikimedia .webm 按 H.264/AAC faststart 转码并缓存，原生支持 HTTP 206 拖动与 iOS Safari 播放"""
    safe_id = re.sub(r"[^a-zA-Z0-9._-]", "_", media_id)[:96]
    VIDEO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    mp4_path = VIDEO_CACHE_DIR / f"{safe_id}.mp4"
    if mp4_path.exists() and mp4_path.stat().st_size > 1024:
        os.utime(mp4_path, None)
        return _serve_mp4_with_range(mp4_path, request)

    with get_db_conn(timeout=4) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT media_url FROM media_evidence WHERE id = %s AND media_type = 'video';", (media_id,))
            row = cur.fetchone()
    if not row or not row[0]:
        raise HTTPException(status_code=404, detail="Video not found")
    src_url = str(row[0])

    transcoded_ok = False
    if not _MEDIA_SEM.acquire(timeout=6.0):
        raise HTTPException(status_code=429, detail="Video proxy busy")
    try:
        tmp_in = VIDEO_CACHE_DIR / f".{safe_id}.webm"
        tmp_out = VIDEO_CACHE_DIR / f".{safe_id}.mp4.tmp"
        req = urllib.request.Request(src_url, headers={"User-Agent": "Lifeline/5.1"})
        with urllib.request.urlopen(req, timeout=14.0) as resp:
            raw_vid = resp.read(32 * 1024 * 1024)
        tmp_in.write_bytes(raw_vid)
        try:
            proc = subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-loglevel",
                    "error",
                    "-i",
                    str(tmp_in),
                    "-t",
                    "120",
                    "-vf",
                    "scale='min(854,iw)':-2",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "25",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "96k",
                    "-movflags",
                    "+faststart",
                    str(tmp_out),
                ],
                capture_output=True,
                timeout=25,
            )
            if proc.returncode == 0 and tmp_out.exists() and tmp_out.stat().st_size > 1024:
                tmp_out.replace(mp4_path)
                _enforce_video_cache_budget()
                transcoded_ok = True
        finally:
            tmp_in.unlink(missing_ok=True)
            tmp_out.unlink(missing_ok=True)
    finally:
        _MEDIA_SEM.release()

    if transcoded_ok and mp4_path.exists():
        return _serve_mp4_with_range(mp4_path, request)
    raise HTTPException(status_code=502, detail="MP4 transcode failed")


@app.post("/api/v1/translate")
def translate_batch(req: TranslateBatchRequest) -> dict[str, Any]:
    """对动态事件/实拍图注按目标语言实时翻译并落库缓存"""
    if not _TRANS_SEM.acquire(timeout=5.0):
        raise HTTPException(status_code=429, detail="Translation queue busy")
    try:
        tgt = req.targetLang if req.targetLang in MYMEMORY_LANG_MAP else "en"
        out: dict[str, str] = {}
        with get_db_conn(timeout=6) as conn:
            for item in req.texts[:16]:
                out[item.key] = _translate_single_cached(conn, item.text, tgt)
        return {"targetLang": tgt, "translations": out}
    finally:
        _TRANS_SEM.release()


def _row_to_item(r: tuple[Any, ...], lang: str = "zh") -> dict[str, Any]:
    translations = r[21] if isinstance(r[21], dict) else {}
    subtitles = r[22] if isinstance(r[22], list) else []
    lang_tr = translations.get(lang) if isinstance(translations.get(lang), dict) else None
    has_zh = bool(re.search(r"[\u4e00-\u9fff]", str(r[4] or "")))
    if lang_tr and lang_tr.get("title"):
        loc_title = str(lang_tr["title"])
        loc_summary = str(lang_tr.get("summary") or (r[6] if lang in ("zh", "zh-TW") else r[7]))
    elif lang in ("zh", "zh-TW"):
        loc_title = str(r[4] if has_zh else r[5])
        loc_summary = str(r[6] if has_zh else r[7])
    else:
        loc_title = str(r[5])
        loc_summary = str(r[7])
    orig_thumb = str(r[14] or "")
    orig_media = str(r[15] or "")
    mid = str(r[0])

    return {
        "id": mid,
        "adm0Iso3": r[1],
        "conflictEventId": r[2],
        "mediaType": r[3],
        "titleZh": r[4],
        "titleEn": r[5],
        "summaryZh": r[6],
        "summaryEn": r[7],
        "localizedTitle": loc_title,
        "localizedSummary": loc_summary,
        "lat": round(float(r[8]), 6),
        "lng": round(float(r[9]), 6),
        "capturedAt": r[10],
        "sourceName": r[11],
        "sourceUrl": r[12],
        "license": r[13],
        "thumbUrl": orig_thumb,
        "microThumbUrl": f"./api/v1/media/thumb/{urllib.parse.quote(mid)}.webp" if orig_thumb else "",
        "mediaUrl": orig_media,
        "mp4FallbackUrl": f"./api/v1/media/video/{urllib.parse.quote(mid)}.mp4" if r[3] == "video" else None,
        "panoProxyUrl": f"./api/v1/media/pano/{urllib.parse.quote(mid)}" if r[3] == "pano_360" else None,
        "prewarCompareUrl": r[16],
        "verificationTier": r[17],
        "graphicWarning": bool(r[18]),
        "isActiveShelterRedacted": bool(r[19]),
        "damageGrade": r[20],
        "subtitles": subtitles,
    }

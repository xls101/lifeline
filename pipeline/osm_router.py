#!/usr/bin/env python3
"""
生命线 · Lifeline 真实 OSM 矢量街道避险 A* 路由引擎
1. 从本地缓存或 OpenFreeMap 匿名瓦片拉取起点周边的 z14 `.pbf` 矢量道路层（零用户定位外传）。
2. 利用纯 Python mvt_decode.parse_mvt_layers 解析 transportation 道路网并构建连通街道路口拓扑图，
   并在 ~22m 栅格粒度上聚合同名/十字路口节点、提取最大连通路网分量，确保真实街区道路高连通。
3. 对落入人道毁伤红线（destroyed/damaged/suspended）与全断网黑洞区的道路施加 32x 惩罚权重，
   规划真正沿街道、路口与桥梁绕行的步行/车行撤离航线。
"""

from __future__ import annotations

from collections import OrderedDict
import hashlib
import heapq
import math
import threading
import time
from pathlib import Path
from typing import Any

from mvt_decode import (
    deg2tile,
    fetch_tiles_cached,
    parse_mvt_layers,
    resolve_openfreemap_template,
)


DEFAULT_ROAD_CACHE = Path("/opt/silent-pulse/data/road_tile_cache")
_TEMPLATE_CACHE: dict[str, Any] = {"url": "", "ts": 0.0}
_GRAPH_LOCK = threading.Lock()
_TILE_ROADS_CACHE: "OrderedDict[tuple[int, int, int], tuple[dict[tuple[int, int], tuple[float, float]], list[tuple[tuple[int, int], tuple[int, int], float, float, float]]]]" = OrderedDict()
_ROUTE_RESULT_CACHE: "OrderedDict[tuple[Any, ...], dict[str, Any]]" = OrderedDict()
_MAX_TILE_CACHE = 384
_MAX_ROUTE_CACHE = 256


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def snap_key(lng: float, lat: float) -> tuple[int, int]:
    """约 ~22m 栅格合并 MVT 瓦片边缝及 T 形交叉口节点"""
    return (round(lng * 4500), round(lat * 4500))


def _get_ofm_template() -> str:
    now = time.time()
    if _TEMPLATE_CACHE["url"] and now - _TEMPLATE_CACHE["ts"] < 3600:
        return str(_TEMPLATE_CACHE["url"])
    try:
        tpl = resolve_openfreemap_template()
        _TEMPLATE_CACHE["url"] = tpl
        _TEMPLATE_CACHE["ts"] = now
        return tpl
    except Exception:
        return "https://tiles.openfreemap.org/planet/20260225_001001_pt/{z}/{x}/{y}.pbf"


def _subdivide_segment(a: tuple[float, float], b: tuple[float, float]) -> list[tuple[float, float]]:
    """对长直线路段按 ~35m 步长插点，提升十字交叉 T 口在 MVT 矢量化中的捕捉连通率"""
    dist_km = haversine_km(a[1], a[0], b[1], b[0])
    if dist_km <= 0.045 or dist_km > 4.0:
        return [a, b]
    steps = min(14, max(2, int(dist_km / 0.035)))
    return [
        (a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps)
        for i in range(steps + 1)
    ]


def _corridor_tiles(
    origin_lat: float,
    origin_lng: float,
    target_lat: float,
    target_lng: float,
    zoom: int,
    max_tiles: int = 28,
) -> list[tuple[int, int, int]]:
    """沿起止点直线走廊采集高连通瓦片链（起终点 3x3 邻域 + 沿线 ±1 宽度走廊）"""
    x1, y1 = deg2tile(origin_lat, origin_lng, zoom)
    x2, y2 = deg2tile(target_lat, target_lng, zoom)
    steps = max(abs(x2 - x1), abs(y2 - y1), 1)
    ordered: list[tuple[int, int, int]] = []
    seen: set[tuple[int, int, int]] = set()

    def _add(tx: int, ty: int) -> None:
        item = (zoom, tx, ty)
        if item not in seen:
            seen.add(item)
            ordered.append(item)

    # 按走廊长度自适应放大可用瓦片配额（最多 64 块 z14，覆盖 65km 跨城撤离全街道网）
    ordered_limit = max(max_tiles, 12)
    for cx, cy in ((x1, y1), (x2, y2)):
        for dx, dy in ((0, 0), (-1, 0), (1, 0), (0, -1), (0, 1)):
            _add(cx + dx, cy + dy)

    # 先铺主骨干线及 ±1 侧邻以确保长距离不断裂
    for i in range(steps + 1):
        t = i / steps
        tx = round(x1 + (x2 - x1) * t)
        ty = round(y1 + (y2 - y1) * t)
        _add(tx, ty)
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            if len(ordered) >= ordered_limit:
                break
            _add(tx + dx, ty + dy)

    return ordered[:ordered_limit]


def _get_or_parse_tile_roads(
    tile_coord: tuple[int, int, int],
    raw: bytes,
) -> tuple[dict[tuple[int, int], tuple[float, float]], list[tuple[tuple[int, int], tuple[int, int], float, float, float]]]:
    """解析并进程级 LRU 缓存单个矢量瓦片的道路节点与边，避免每次请求重复解码 PBF。"""
    with _GRAPH_LOCK:
        hit = _TILE_ROADS_CACHE.get(tile_coord)
        if hit is not None:
            _TILE_ROADS_CACHE.move_to_end(tile_coord)
            return hit

    zoom, tx, ty = tile_coord
    t_nodes: dict[tuple[int, int], tuple[float, float]] = {}
    t_edges: list[tuple[tuple[int, int], tuple[int, int], float, float, float]] = []

    layers = parse_mvt_layers(raw, zoom, tx, ty, wanted_layers={"transportation"})
    for feat in layers.get("transportation") or []:
        if feat.get("type") != 2:
            continue
        props = feat.get("props") or {}
        if str(props.get("class") or "") in ("rail", "ferry", "transit"):
            continue
        for raw_line in feat.get("paths") or []:
            if len(raw_line) < 2:
                continue
            dense_pts: list[tuple[float, float]] = []
            for idx in range(len(raw_line) - 1):
                seg = _subdivide_segment(
                    (float(raw_line[idx][0]), float(raw_line[idx][1])),
                    (float(raw_line[idx + 1][0]), float(raw_line[idx + 1][1])),
                )
                dense_pts.extend(seg[:-1] if idx < len(raw_line) - 2 else seg)

            prev_k = None
            prev_pt = None
            for pt in dense_pts:
                lng_p, lat_p = float(pt[0]), float(pt[1])
                k = snap_key(lng_p, lat_p)
                if k not in t_nodes:
                    t_nodes[k] = (lng_p, lat_p)
                if prev_k is not None and prev_k != k and prev_pt is not None:
                    seg_km = haversine_km(prev_pt[1], prev_pt[0], lat_p, lng_p)
                    if 0.0005 < seg_km <= 4.0:
                        mid_lat = (prev_pt[1] + lat_p) * 0.5
                        mid_lng = (prev_pt[0] + lng_p) * 0.5
                        t_edges.append((prev_k, k, seg_km, mid_lat, mid_lng))
                prev_k = k
                prev_pt = (lng_p, lat_p)

    val = (t_nodes, t_edges)
    with _GRAPH_LOCK:
        _TILE_ROADS_CACHE[tile_coord] = val
        _TILE_ROADS_CACHE.move_to_end(tile_coord)
        while len(_TILE_ROADS_CACHE) > _MAX_TILE_CACHE:
            _TILE_ROADS_CACHE.popitem(last=False)
    return val


def collect_local_road_graph(
    center_lat: float,
    center_lng: float,
    target_lat: float,
    target_lng: float,
    hazards: list[dict[str, float]],
    cache_dir: Path = DEFAULT_ROAD_CACHE,
    zoom: int = 14,
    max_tiles: int = 48,
) -> tuple[dict[tuple[int, int], tuple[float, float]], dict[tuple[int, int], list[tuple[tuple[int, int], float]]]]:
    cache_dir.mkdir(parents=True, exist_ok=True)
    coords = _corridor_tiles(
        center_lat,
        center_lng,
        target_lat,
        target_lng,
        zoom=zoom,
        max_tiles=max_tiles if zoom >= 14 else 24,
    )

    with _GRAPH_LOCK:
        missing_coords = [c for c in coords if c not in _TILE_ROADS_CACHE]

    tiles_bytes = (
        fetch_tiles_cached(_get_ofm_template(), missing_coords, cache_dir, max_workers=8)
        if missing_coords
        else {}
    )

    nodes: dict[tuple[int, int], tuple[float, float]] = {}
    adj: dict[tuple[int, int], list[tuple[tuple[int, int], float]]] = {}

    for c in coords:
        if c in tiles_bytes:
            t_nodes, t_edges = _get_or_parse_tile_roads(c, tiles_bytes[c])
        else:
            with _GRAPH_LOCK:
                cached_tile = _TILE_ROADS_CACHE.get(c)
            if cached_tile is None:
                continue
            t_nodes, t_edges = cached_tile

        nodes.update(t_nodes)
        for u, v, seg_km, mid_lat, mid_lng in t_edges:
            penalty = 1.0
            for hz in hazards:
                if haversine_km(mid_lat, mid_lng, hz["lat"], hz["lng"]) < hz["bufferKm"]:
                    penalty = 32.0
                    break
            cost = seg_km * penalty
            adj.setdefault(u, []).append((v, cost))
            adj.setdefault(v, []).append((u, cost))

    return nodes, adj


def compute_street_safe_route(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    hazards: list[dict[str, float]],
    cache_dir: Path = DEFAULT_ROAD_CACHE,
) -> dict[str, Any]:
    haz_sig = tuple(
        sorted((round(float(h["lat"]), 3), round(float(h["lng"]), 3), round(float(h.get("bufferKm", 1.6)), 1)) for h in hazards)
    )
    route_key = (
        round(origin_lat, 4),
        round(origin_lng, 4),
        round(dest_lat, 4),
        round(dest_lng, 4),
        haz_sig,
    )
    with _GRAPH_LOCK:
        cached_res = _ROUTE_RESULT_CACHE.get(route_key)
        if cached_res is not None:
            _ROUTE_RESULT_CACHE.move_to_end(route_key)
            return cached_res

    direct_km = haversine_km(origin_lat, origin_lng, dest_lat, dest_lng)
    used_road_graph = False
    waypoints: list[list[float]] = [[round(origin_lng, 6), round(origin_lat, 6)]]
    avoided_count = 0

    if 0.08 <= direct_km <= 120.0:
        zoom_plan = [14, 12] if direct_km <= 68.0 else [12]
        for route_zoom in zoom_plan:
            if used_road_graph:
                break
            try:
                tile_budget = min(68, max(32, int(direct_km * 1.8))) if route_zoom >= 14 else 26
                nodes, adj = collect_local_road_graph(
                    origin_lat,
                    origin_lng,
                    dest_lat,
                    dest_lng,
                    hazards,
                    cache_dir=cache_dir,
                    zoom=route_zoom,
                    max_tiles=tile_budget,
                )
                if len(nodes) >= 12 and len(adj) >= 12:
                    cand_starts = sorted(
                        nodes.keys(),
                        key=lambda k: haversine_km(origin_lat, origin_lng, nodes[k][1], nodes[k][0]),
                    )[:10]
                    best_pair: tuple[tuple[int, int], tuple[int, int], float] | None = None
                    best_reach: set[tuple[int, int]] = set()
                    start_k = cand_starts[0]
                    seen_global: set[tuple[int, int]] = set()
                    for sk in cand_starts:
                        if sk in seen_global:
                            continue
                        q = [sk]
                        vis = {sk}
                        while q and len(vis) < 42000:
                            c = q.pop()
                            for nx, _ in adj.get(c, ()):
                                if nx not in vis:
                                    vis.add(nx)
                                    q.append(nx)
                        seen_global.update(vis)
                        gk = min(
                            vis,
                            key=lambda k: haversine_km(dest_lat, dest_lng, nodes[k][1], nodes[k][0]),
                        )
                        gd = haversine_km(dest_lat, dest_lng, nodes[gk][1], nodes[gk][0])
                        if best_pair is None or gd < best_pair[2] - 0.15 or (abs(gd - best_pair[2]) <= 0.15 and len(vis) > len(best_reach)):
                            best_pair = (sk, gk, gd)
                            best_reach = vis
                            start_k = sk
                        if gd < 1.0 and len(vis) >= 300:
                            break

                    if best_pair and best_reach:
                        start_k, goal_k, g_dist = best_pair
                        s_dist = haversine_km(origin_lat, origin_lng, nodes[start_k][1], nodes[start_k][0])
                        if s_dist < max(2.8, direct_km * 0.25) and g_dist < max(4.2, direct_km * 0.45) and start_k != goal_k:
                            pq: list[tuple[float, tuple[int, int]]] = [(0.0, start_k)]
                            g_score: dict[tuple[int, int], float] = {start_k: 0.0}
                            came: dict[tuple[int, int], tuple[int, int]] = {}
                            goal_pt = nodes[goal_k]
                            found = False
                            visited = 0
                            while pq and visited < 65000:
                                _, cur = heapq.heappop(pq)
                                visited += 1
                                if cur == goal_k:
                                    found = True
                                    break
                                cur_g = g_score[cur]
                                for nxt, w in adj.get(cur, ()):
                                    ng = cur_g + w
                                    if ng < g_score.get(nxt, 1e18):
                                        g_score[nxt] = ng
                                        came[nxt] = cur
                                        nx_pt = nodes[nxt]
                                        h = haversine_km(nx_pt[1], nx_pt[0], goal_pt[1], goal_pt[0])
                                        heapq.heappush(pq, (ng + h, nxt))

                            if found:
                                chain: list[tuple[int, int]] = []
                                c = goal_k
                                while c in came:
                                    chain.append(c)
                                    c = came[c]
                                chain.append(start_k)
                                chain.reverse()
                                step = max(1, len(chain) // 110)
                                for idx, ck in enumerate(chain):
                                    if idx == 0 or idx == len(chain) - 1 or idx % step == 0:
                                        px, py = nodes[ck]
                                        waypoints.append([round(px, 6), round(py, 6)])
                                        for hz in hazards:
                                            if haversine_km(py, px, hz["lat"], hz["lng"]) < hz["bufferKm"] * 1.1:
                                                avoided_count += 1
                                used_road_graph = True
            except Exception:
                used_road_graph = False

    if not used_road_graph:
        seg_dx = dest_lng - origin_lng
        seg_dy = dest_lat - origin_lat
        seg_len = math.hypot(seg_dx, seg_dy) or 1.0
        nx = -seg_dy / seg_len
        ny = seg_dx / seg_len
        inserted: list[tuple[float, list[float]]] = []
        len_sq = seg_dx * seg_dx + seg_dy * seg_dy
        for hz in hazards:
            t = (
                max(0.0, min(1.0, ((hz["lng"] - origin_lng) * seg_dx + (hz["lat"] - origin_lat) * seg_dy) / len_sq))
                if len_sq > 1e-10
                else 0.0
            )
            proj_x = origin_lng + seg_dx * t
            proj_y = origin_lat + seg_dy * t
            d_km = haversine_km(hz["lat"], hz["lng"], proj_y, proj_x)
            if 0.08 < t < 0.92 and d_km < hz["bufferKm"]:
                avoided_count += 1
                side = 1.0 if ((proj_x - hz["lng"]) * nx + (proj_y - hz["lat"]) * ny) >= 0 else -1.0
                push_deg = (hz["bufferKm"] * 1.35) / 111.0
                wx = round(hz["lng"] + side * nx * push_deg, 6)
                wy = round(max(-85.0, min(85.0, hz["lat"] + side * ny * push_deg)), 6)
                inserted.append((t, [wx, wy]))
        inserted.sort(key=lambda x: x[0])
        for _, pt in inserted[:4]:
            waypoints.append(pt)

    waypoints.append([round(dest_lng, 6), round(dest_lat, 6)])

    total_km = 0.0
    for i in range(len(waypoints) - 1):
        total_km += haversine_km(waypoints[i][1], waypoints[i][0], waypoints[i + 1][1], waypoints[i + 1][0])

    res = {
        "usedRoadGraph": used_road_graph,
        "directDistanceKm": round(direct_km, 2),
        "routeDistanceKm": round(total_km, 2),
        "estimatedWalkMinutes": max(2, round((total_km / 4.2) * 60)),
        "estimatedDriveMinutes": max(1, round((total_km / 38.0) * 60)),
        "avoidedHazards": min(avoided_count, len(hazards)),
        "waypoints": waypoints,
    }
    with _GRAPH_LOCK:
        _ROUTE_RESULT_CACHE[route_key] = res
        _ROUTE_RESULT_CACHE.move_to_end(route_key)
        while len(_ROUTE_RESULT_CACHE) > _MAX_ROUTE_CACHE:
            _ROUTE_RESULT_CACHE.popitem(last=False)
    return res


def extract_nearby_osm_aid_pois(
    lat: float,
    lng: float,
    cache_dir: Path = DEFAULT_ROAD_CACHE,
    radius_km: float = 12.0,
    limit: int = 16,
) -> list[dict[str, Any]]:
    """从本地缓存或 OpenFreeMap z14 POI 矢量瓦片直接提取起点周边的真实医院、诊所、药房与避难设施（绝不泄露用户坐标至第三方地理接口）"""
    cache_dir.mkdir(parents=True, exist_ok=True)
    cx, cy = deg2tile(lat, lng, 14)
    coords = [(14, cx + dx, cy + dy) for dx in range(-2, 3) for dy in range(-2, 3)]
    tpl = _get_ofm_template()
    tiles_bytes = fetch_tiles_cached(tpl, coords, cache_dir, max_workers=6)

    wanted_classes = {
        "hospital": ("HOSPITAL", 10),
        "clinic": ("CLINIC", 20),
        "doctors": ("CLINIC", 25),
        "pharmacy": ("PHARMACY", 35),
        "shelter": ("SHELTER", 15),
        "school": ("SCHOOL/SHELTER", 45),
        "university": ("CAMPUS/SHELTER", 50),
        "town_hall": ("CIVIC HUB", 55),
        "fire_station": ("RESCUE/FIRE", 30),
        "railway_station": ("TRANSIT HUB", 60),
        "ferry_terminal": ("PORT/EVAC", 65),
    }

    seen: set[str] = set()
    pois: list[dict[str, Any]] = []

    for (_z, tx, ty), raw in tiles_bytes.items():
        try:
            layers = parse_mvt_layers(raw, 14, tx, ty, wanted_layers={"poi"})
            for feat in layers.get("poi") or []:
                props = feat.get("props") or {}
                pcls = str(props.get("class") or "").lower()
                psub = str(props.get("subclass") or "").lower()
                hit_kind = wanted_classes.get(psub) or wanted_classes.get(pcls)
                if not hit_kind:
                    continue
                paths = feat.get("paths") or []
                if not paths or not paths[0]:
                    continue
                plng, plat = float(paths[0][0][0]), float(paths[0][0][1])
                dist = haversine_km(lat, lng, plat, plng)
                if dist > radius_km:
                    continue

                raw_name = str(props.get("name:en") or props.get("name") or "").strip()
                zh_name = str(props.get("name:zh") or "").strip() or raw_name or hit_kind[0]
                if not raw_name and not zh_name:
                    continue
                dedup_key = f"{hit_kind[0]}:{raw_name.lower()}:{round(plat, 3)}:{round(plng, 3)}"
                if dedup_key in seen:
                    continue
                seen.add(dedup_key)

                pois.append(
                    {
                        "id": f"osm-poi-{abs(hash(dedup_key)) % 10_000_000}",
                        "orgType": hit_kind[0],
                        "priority": hit_kind[1],
                        "nameZh": zh_name[:90],
                        "nameEn": (raw_name or zh_name)[:90],
                        "lat": round(plat, 6),
                        "lng": round(plng, 6),
                        "distanceKm": round(dist, 2),
                        "source": "OpenStreetMap Local POI",
                    }
                )
        except Exception:
            continue

    pois.sort(key=lambda x: (x["priority"], x["distanceKm"]))
    return pois[:limit]

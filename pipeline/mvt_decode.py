#!/usr/bin/env python3
"""
纯 Python 3.12 标准库 Mapbox Vector Tile (.pbf) 解码与 WGS84 几何提取器
用于直接从 OpenFreeMap 开源矢量瓦片中抽取真实建筑多边形、住宅区、道路走廊与聚落点，
驱动 1:1 伤亡点云的真实街区/路网空间重建，并支持战区离线矢量包统计。
"""

from __future__ import annotations

import gzip
import math
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any


USER_AGENT = "SilentPulse/4.0 (Humanitarian-Observatory; contact@local)"


def _read_varint(buf: bytes, pos: int) -> tuple[int, int]:
    res = 0
    shift = 0
    while True:
        b = buf[pos]
        pos += 1
        res |= (b & 0x7F) << shift
        if not (b & 0x80):
            return res, pos
        shift += 7


def _zigzag(n: int) -> int:
    return (n >> 1) ^ -(n & 1)


def _skip_field(buf: bytes, pos: int, wire: int) -> int:
    if wire == 0:
        _, pos = _read_varint(buf, pos)
    elif wire == 2:
        ln, pos = _read_varint(buf, pos)
        pos += ln
    elif wire == 1:
        pos += 8
    elif wire == 5:
        pos += 4
    elif wire == 3:
        # 已弃用的 group 开始标记，容错跳过
        while pos < len(buf):
            t, pos = _read_varint(buf, pos)
            if (t & 7) == 4:
                break
            pos = _skip_field(buf, pos, t & 7)
    return pos


def _decode_value(vbuf: bytes) -> Any:
    pos, end = 0, len(vbuf)
    while pos < end:
        tag, pos = _read_varint(vbuf, pos)
        fn, wire = tag >> 3, tag & 7
        if fn == 1 and wire == 2:
            ln, pos = _read_varint(vbuf, pos)
            return vbuf[pos : pos + ln].decode("utf-8", errors="ignore")
        if fn in (2, 3) and wire == 5:
            pos += 4
            return None
        if fn in (4, 5, 6) and wire == 0:
            val, pos = _read_varint(vbuf, pos)
            return _zigzag(val) if fn == 6 else val
        if fn == 7 and wire == 0:
            val, pos = _read_varint(vbuf, pos)
            return bool(val)
        pos = _skip_field(vbuf, pos, wire)
    return None


def _decode_packed_uints(buf: bytes) -> list[int]:
    out: list[int] = []
    pos, end = 0, len(buf)
    while pos < end:
        v, pos = _read_varint(buf, pos)
        out.append(v)
    return out


def deg2tile(lat: float, lng: float, zoom: int) -> tuple[int, int]:
    clamped = max(-85.0511, min(85.0511, lat))
    n = 2.0 ** zoom
    tx = int((lng + 180.0) / 360.0 * n)
    ty = int((1.0 - math.asinh(math.tan(math.radians(clamped))) / math.pi) / 2.0 * n)
    max_xy = int(n) - 1
    return max(0, min(max_xy, tx)), max(0, min(max_xy, ty))


def tile_xy_to_lnglat(x: float, y: float, z: int, tx: int, ty: int, extent: int) -> tuple[float, float]:
    n = 2.0 ** z
    nx = (tx + x / extent) / n
    ny = (ty + y / extent) / n
    lng = nx * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * ny))))
    return lng, lat


def _decode_geometry_paths(geom_ints: list[int]) -> list[list[tuple[int, int]]]:
    paths: list[list[tuple[int, int]]] = []
    cur: list[tuple[int, int]] = []
    cx, cy = 0, 0
    i, n = 0, len(geom_ints)
    while i < n:
        cmd_int = geom_ints[i]
        i += 1
        cmd = cmd_int & 0x7
        cnt = cmd_int >> 3
        if cmd == 1:  # MoveTo
            for _ in range(cnt):
                if cur:
                    paths.append(cur)
                    cur = []
                if i + 1 >= n:
                    break
                cx += _zigzag(geom_ints[i])
                cy += _zigzag(geom_ints[i + 1])
                i += 2
                cur.append((cx, cy))
        elif cmd == 2:  # LineTo
            for _ in range(cnt):
                if i + 1 >= n:
                    break
                cx += _zigzag(geom_ints[i])
                cy += _zigzag(geom_ints[i + 1])
                i += 2
                cur.append((cx, cy))
        elif cmd == 7:  # ClosePath
            if cur and cur[0] != cur[-1]:
                cur.append(cur[0])
            if cur:
                paths.append(cur)
                cur = []
    if cur:
        paths.append(cur)
    return paths


def parse_mvt_layers(
    raw_bytes: bytes,
    z: int,
    tx: int,
    ty: int,
    wanted_layers: set[str] | None = None,
) -> dict[str, list[dict[str, Any]]]:
    """解析单个 PBF 瓦片并返回按图层分类的 WGS84 几何特征。"""
    if raw_bytes[:2] == b"\x1f\x8b":
        raw_bytes = gzip.decompress(raw_bytes)

    result: dict[str, list[dict[str, Any]]] = {}
    pos, end = 0, len(raw_bytes)
    while pos < end:
        tag, pos = _read_varint(raw_bytes, pos)
        fn, wire = tag >> 3, tag & 7
        if fn == 3 and wire == 2:
            ln, pos = _read_varint(raw_bytes, pos)
            lbuf = raw_bytes[pos : pos + ln]
            pos += ln
            lp, lend = 0, len(lbuf)
            lname, extent = "", 4096
            keys: list[str] = []
            vals: list[Any] = []
            raw_feats: list[bytes] = []

            while lp < lend:
                lt, lp = _read_varint(lbuf, lp)
                lfn, lw = lt >> 3, lt & 7
                if lfn == 1 and lw == 2:
                    l, lp = _read_varint(lbuf, lp)
                    lname = lbuf[lp : lp + l].decode("utf-8", errors="ignore")
                    lp += l
                elif lfn == 5 and lw == 0:
                    extent, lp = _read_varint(lbuf, lp)
                elif lfn == 2 and lw == 2:
                    l, lp = _read_varint(lbuf, lp)
                    raw_feats.append(lbuf[lp : lp + l])
                    lp += l
                elif lfn == 3 and lw == 2:
                    l, lp = _read_varint(lbuf, lp)
                    keys.append(lbuf[lp : lp + l].decode("utf-8", errors="ignore"))
                    lp += l
                elif lfn == 4 and lw == 2:
                    l, lp = _read_varint(lbuf, lp)
                    vals.append(_decode_value(lbuf[lp : lp + l]))
                    lp += l
                else:
                    lp = _skip_field(lbuf, lp, lw)

            if wanted_layers and lname not in wanted_layers:
                continue

            parsed_feats: list[dict[str, Any]] = []
            for fbuf in raw_feats:
                fp, fend = 0, len(fbuf)
                geom_type = 0
                tags_list: list[int] = []
                geom_ints: list[int] = []
                while fp < fend:
                    ft, fp = _read_varint(fbuf, fp)
                    ffn, fw = ft >> 3, ft & 7
                    if ffn == 3 and fw == 0:
                        geom_type, fp = _read_varint(fbuf, fp)
                    elif ffn == 2 and fw == 2:
                        l, fp = _read_varint(fbuf, fp)
                        tags_list = _decode_packed_uints(fbuf[fp : fp + l])
                        fp += l
                    elif ffn == 4 and fw == 2:
                        l, fp = _read_varint(fbuf, fp)
                        geom_ints = _decode_packed_uints(fbuf[fp : fp + l])
                        fp += l
                    else:
                        fp = _skip_field(fbuf, fp, fw)

                props: dict[str, Any] = {}
                for ti in range(0, len(tags_list) - 1, 2):
                    ki, vi = tags_list[ti], tags_list[ti + 1]
                    if ki < len(keys) and vi < len(vals):
                        props[keys[ki]] = vals[vi]

                paths_tile = _decode_geometry_paths(geom_ints)
                paths_wgs = [
                    [tile_xy_to_lnglat(px, py, z, tx, ty, extent) for px, py in p]
                    for p in paths_tile
                    if p
                ]
                if paths_wgs:
                    parsed_feats.append({"type": geom_type, "props": props, "paths": paths_wgs})
            result[lname] = parsed_feats
        else:
            pos = _skip_field(raw_bytes, pos, wire)
    return result


def resolve_openfreemap_template() -> str:
    """动态读取 OpenFreeMap 最新瓦片地址模板，避免写死过期时间戳。"""
    import json

    req = urllib.request.Request("https://tiles.openfreemap.org/planet", headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=15) as resp:
        tj = json.loads(resp.read().decode("utf-8"))
    return str(tj["tiles"][0])


def fetch_tiles_cached(
    template: str,
    coords: list[tuple[int, int, int]],
    cache_dir: Path,
    max_workers: int = 12,
) -> dict[tuple[int, int, int], bytes]:
    """并发抓取 OpenFreeMap PBF 瓦片并缓存本地磁盘，失败瓦片自动跳过。"""
    cache_dir.mkdir(parents=True, exist_ok=True)
    out: dict[tuple[int, int, int], bytes] = {}
    missing: list[tuple[int, int, int]] = []

    for z, tx, ty in coords:
        cpath = cache_dir / f"{z}_{tx}_{ty}.pbf"
        if cpath.exists() and cpath.stat().st_size > 0:
            out[(z, tx, ty)] = cpath.read_bytes()
        else:
            missing.append((z, tx, ty))

    if not missing:
        return out

    def _download(item: tuple[int, int, int]) -> tuple[tuple[int, int, int], bytes | None]:
        z, tx, ty = item
        url = template.replace("{z}", str(z)).replace("{x}", str(tx)).replace("{y}", str(ty))
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = resp.read()
            (cache_dir / f"{z}_{tx}_{ty}.pbf").write_bytes(data)
            return item, data
        except Exception:
            return item, None

    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        futs = [pool.submit(_download, item) for item in missing]
        for fut in as_completed(futs):
            k, data = fut.result()
            if data:
                out[k] = data
    return out

#!/usr/bin/env python3
"""
生命线 · Lifeline 离线全球地理底座构建器
1. 将 CC-BY 4.0 dbip-city-lite.csv.gz 转为零外传毫秒级 SQLite IPv4 范围库 (ip_blocks_v4)
2. 将 GeoNames cities5000.zip 转为全球多语种城市与村镇快速索引 (geoname_cities + 别名词缀索引)
查询任何国家/地区耗时 < 2ms，不向任何外部 API 泄露访问者 IP。
"""

from __future__ import annotations

import argparse
import csv
import gzip
import io
import ipaddress
import sqlite3
import zipfile
from pathlib import Path


def ip_to_int(ip_str: str) -> int:
    return int(ipaddress.IPv4Address(ip_str))


def build_sqlite(
    dbip_gz: Path,
    cities_zip: Path,
    out_sqlite: Path,
) -> dict[str, int]:
    tmp_sqlite = out_sqlite.with_suffix(".tmp.sqlite")
    if tmp_sqlite.exists():
        tmp_sqlite.unlink()
    out_sqlite.parent.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(str(tmp_sqlite))
    conn.execute("PRAGMA journal_mode = OFF;")
    conn.execute("PRAGMA synchronous = OFF;")
    conn.execute("PRAGMA temp_store = MEMORY;")

    conn.execute(
        """
        CREATE TABLE ip_blocks_v4 (
            ip_end INTEGER PRIMARY KEY,
            ip_start INTEGER NOT NULL,
            country_code TEXT NOT NULL,
            region TEXT NOT NULL,
            city TEXT NOT NULL,
            lat REAL NOT NULL,
            lng REAL NOT NULL
        );
        """
    )

    conn.execute(
        """
        CREATE TABLE geoname_cities (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            asciiname TEXT NOT NULL,
            alt_names TEXT NOT NULL,
            search_blob TEXT NOT NULL,
            country_code TEXT NOT NULL,
            lat REAL NOT NULL,
            lng REAL NOT NULL,
            population INTEGER NOT NULL
        );
        """
    )

    # 1. 导入 dbip-city-lite IPv4 段落（保持按 ip_end 严格有序写入 B-Tree）
    ip_count = 0
    if dbip_gz.exists():
        batch: list[tuple[int, int, str, str, str, float, float]] = []
        with gzip.open(dbip_gz, "rt", encoding="utf-8", errors="ignore") as f:
            reader = csv.reader(f)
            for row in reader:
                if len(row) < 8:
                    continue
                ip_s, ip_e, _cont, country, state, city, lat_s, lng_s = row[:8]
                if ":" in ip_s or ":" in ip_e:
                    continue
                try:
                    s_int = ip_to_int(ip_s)
                    e_int = ip_to_int(ip_e)
                    lat = float(lat_s)
                    lng = float(lng_s)
                except ValueError:
                    continue
                if not country or country == "ZZ":
                    continue
                batch.append((e_int, s_int, country[:4], state[:80], city[:120], lat, lng))
                if len(batch) >= 25000:
                    conn.executemany(
                        "INSERT OR IGNORE INTO ip_blocks_v4 VALUES (?, ?, ?, ?, ?, ?, ?);",
                        batch,
                    )
                    ip_count += len(batch)
                    batch.clear()
        if batch:
            conn.executemany(
                "INSERT OR IGNORE INTO ip_blocks_v4 VALUES (?, ?, ?, ?, ?, ?, ?);",
                batch,
            )
            ip_count += len(batch)

    # 2. 导入 GeoNames cities5000.zip 全球多语言城镇/城市表（按人口倒序便于快速命中）
    city_count = 0
    if cities_zip.exists():
        city_batch: list[tuple[int, str, str, str, str, str, float, float, int]] = []
        with zipfile.ZipFile(cities_zip, "r") as zf:
            names = [n for n in zf.namelist() if n.endswith(".txt")]
            if names:
                with zf.open(names[0], "r") as raw:
                    txt_stream = io.TextIOWrapper(raw, encoding="utf-8", errors="ignore")
                    reader = csv.reader(txt_stream, delimiter="\t")
                    for row in reader:
                        if len(row) < 15:
                            continue
                        try:
                            gid = int(row[0])
                            name = row[1][:120]
                            ascii_name = row[2][:120]
                            alt = row[3][:600]
                            lat = float(row[4])
                            lng = float(row[5])
                            country = row[8][:4]
                            pop = int(row[14] or 0)
                        except ValueError:
                            continue
                        search_blob = f" {name.lower()} {ascii_name.lower()} {alt.lower()} {country.lower()} "
                        city_batch.append(
                            (gid, name, ascii_name, alt, search_blob, country, lat, lng, pop)
                        )
                        if len(city_batch) >= 5000:
                            conn.executemany(
                                "INSERT OR REPLACE INTO geoname_cities VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);",
                                city_batch,
                            )
                            city_count += len(city_batch)
                            city_batch.clear()
        if city_batch:
            conn.executemany(
                "INSERT OR REPLACE INTO geoname_cities VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);",
                city_batch,
            )
            city_count += len(city_batch)

    conn.execute("CREATE INDEX IF NOT EXISTS idx_geo_pop ON geoname_cities (population DESC);")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_geo_ascii ON geoname_cities (asciiname);")
    conn.commit()
    conn.close()

    tmp_sqlite.replace(out_sqlite)
    return {"ip_blocks_v4": ip_count, "geoname_cities": city_count}


def lookup_ip_v4(sqlite_path: Path, ip_str: str) -> dict | None:
    if not sqlite_path.exists():
        return None
    try:
        ip_obj = ipaddress.ip_address(ip_str)
    except ValueError:
        return None
    if ip_obj.version != 4:
        return None
    val = int(ip_obj)
    conn = sqlite3.connect(f"file:{sqlite_path}?mode=ro", uri=True, timeout=2.0)
    try:
        cur = conn.execute(
            """
            SELECT ip_start, ip_end, country_code, region, city, lat, lng
            FROM ip_blocks_v4
            WHERE ip_end >= ?
            ORDER BY ip_end ASC
            LIMIT 1;
            """,
            (val,),
        )
        row = cur.fetchone()
        if not row or val < row[0]:
            return None
        return {
            "countryCode": row[2],
            "region": row[3],
            "city": row[4] or row[3] or row[2],
            "lat": round(float(row[5]), 5),
            "lng": round(float(row[6]), 5),
        }
    finally:
        conn.close()


def search_geonames(sqlite_path: Path, query: str, limit: int = 8) -> list[dict]:
    if not sqlite_path.exists():
        return []
    q = query.strip().lower()
    if len(q) < 2:
        return []
    conn = sqlite3.connect(f"file:{sqlite_path}?mode=ro", uri=True, timeout=2.0)
    try:
        cur = conn.execute(
            """
            SELECT id, name, asciiname, country_code, lat, lng, population
            FROM geoname_cities
            WHERE search_blob LIKE ?
            ORDER BY
              CASE WHEN LOWER(name) = ? OR LOWER(asciiname) = ? THEN 0
                   WHEN LOWER(asciiname) LIKE ? THEN 1
                   ELSE 2 END,
              population DESC
            LIMIT ?;
            """,
            (f"%{q}%", q, q, f"{q}%", max(1, min(20, limit))),
        )
        out = []
        for row in cur.fetchall():
            out.append(
                {
                    "id": f"gn-{row[0]}",
                    "name": row[1],
                    "asciiName": row[2],
                    "countryCode": row[3],
                    "lat": round(float(row[4]), 5),
                    "lng": round(float(row[5]), 5),
                    "population": int(row[6]),
                    "source": "GeoNames Offline",
                }
            )
        return out
    finally:
        conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="构建 Lifeline 离线 GeoIP + GeoNames SQLite 底座")
    parser.add_argument("--dbip-gz", type=Path, default=Path("/opt/silent-pulse/data/geo/dbip-city-lite.csv.gz"))
    parser.add_argument("--cities-zip", type=Path, default=Path("/opt/silent-pulse/data/geo/cities5000.zip"))
    parser.add_argument("--out", type=Path, default=Path("/opt/silent-pulse/data/geo.sqlite"))
    args = parser.parse_args()

    res = build_sqlite(args.dbip_gz, args.cities_zip, args.out)
    print(f"[build_geo_db] built {args.out}: ip_blocks_v4={res['ip_blocks_v4']}, geoname_cities={res['geoname_cities']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

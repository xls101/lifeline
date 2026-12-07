#!/usr/bin/env python3
"""
Silent Pulse 静态 JSON 导出与健康校验脚本 v2（Python 3.12 标准库，零外部依赖）
用法：
  python3 export_static_json.py --mode check --data-dir /opt/silent-pulse/web/dist/data
  python3 export_static_json.py --mode export --data-dir /opt/silent-pulse/web/dist/data
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any


REQUIRED_FILES = [
    "meta.json",
    "conflicts.json",
    "aid_nodes.json",
    "blackouts.json",
    "redlines.json",
    "daily_trends.json",
    "admin_regions.json",
    "pointcloud_meta.json",
    "live_telemetry.json",
]

REQUIRED_BINARIES = [
    "casualty_killed.bin",
    "casualty_injured.bin",
]


def load_env_file(env_path: Path) -> dict[str, str]:
    """解析 .env 键值配置，不依赖 python-dotenv。"""
    env_vars: dict[str, str] = {}
    if not env_path.exists():
        return env_vars
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        env_vars[key.strip()] = val.strip().strip('"').strip("'")
    return env_vars


def run_psql(sql: str, env_vars: dict[str, str]) -> str:
    """使用系统 psql 执行只读/事务查询并返回去空白文本。"""
    pg_env = os.environ.copy()
    db_host = env_vars.get("PGHOST", "127.0.0.1")
    db_port = env_vars.get("PGPORT", "5432")
    db_name = env_vars.get("PGDATABASE", "silent_pulse")
    db_user = env_vars.get("PGUSER", "silent_pulse_user")
    db_pass = env_vars.get("PGPASSWORD", "")
    if db_pass:
        pg_env["PGPASSWORD"] = db_pass

    cmd = [
        "psql",
        "-h",
        db_host,
        "-p",
        db_port,
        "-U",
        db_user,
        "-d",
        db_name,
        "-X",
        "-A",
        "-t",
        "-v",
        "ON_ERROR_STOP=1",
        "-c",
        sql,
    ]
    proc = subprocess.run(cmd, env=pg_env, capture_output=True, text=True, check=True)
    return proc.stdout.strip()


def validate_static_json_dir(data_dir: Path) -> dict[str, int]:
    """校验静态 JSON 目录全套数据与 1:1 二进制点云文件合法性。"""
    summary: dict[str, int] = {}
    for filename in REQUIRED_FILES:
        file_path = data_dir / filename
        if not file_path.exists():
            raise FileNotFoundError(f"Missing static data file: {file_path}")
        payload = json.loads(file_path.read_text(encoding="utf-8"))
        if isinstance(payload, list):
            summary[filename] = len(payload)
        elif isinstance(payload, dict) and "features" in payload and isinstance(payload["features"], list):
            summary[filename] = len(payload["features"])
        elif isinstance(payload, dict):
            summary[filename] = 1
        else:
            raise ValueError(f"Unexpected JSON root type in {filename}")

    for bin_name in REQUIRED_BINARIES:
        bin_path = data_dir / bin_name
        if not bin_path.exists():
            raise FileNotFoundError(f"Missing pointcloud binary file: {bin_path}")
        byte_len = bin_path.stat().st_size
        if byte_len == 0 or byte_len % 12 != 0:
            raise ValueError(f"Corrupted binary pointcloud alignment in {bin_name}: {byte_len}")
        summary[bin_name] = byte_len // 12

    return summary


def atomic_write_json(target_path: Path, data: Any) -> None:
    """使用同目录临时文件原子写入 JSON，防止读取半截文件。"""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        dir=str(target_path.parent),
        prefix=f".{target_path.name}.",
        delete=False,
    ) as tmp:
        tmp.write(serialized)
        tmp_path = Path(tmp.name)
    os.chmod(tmp_path, 0o644)
    os.replace(tmp_path, target_path)


def export_from_postgres(data_dir: Path, env_vars: dict[str, str]) -> None:
    """从 PostgreSQL 读取已核验数据并原子导出至静态目录。"""
    published_count_raw = run_psql(
        "SELECT COUNT(*) FROM conflict_events WHERE is_published = TRUE;",
        env_vars,
    )
    published_count = int(published_count_raw or "0")
    if published_count == 0:
        print(
            "[SAFEGUARD] conflict_events 中暂无 is_published = TRUE 记录，"
            "跳过覆盖现有静态 JSON（保持公开核验基线完整性）。"
        )
        return

    meta_json = run_psql(
        """
        SELECT json_build_object(
          'dataMode', data_mode,
          'syncStatus', sync_status,
          'lastSyncedAt', to_char(last_synced_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          'cumulativeReferencePeriod', json_build_object('zh', cumulative_ref_zh, 'en', cumulative_ref_en),
          'methodologyNote', json_build_object('zh', methodology_zh, 'en', methodology_en),
          'disclaimer', json_build_object('zh', disclaimer_zh, 'en', disclaimer_en),
          'sourceFeeds', source_feeds
        )::text
        FROM dataset_meta WHERE id = 1;
        """,
        env_vars,
    )
    conflicts_json = run_psql(
        """
        SELECT COALESCE(json_agg(row_obj ORDER BY event_date DESC), '[]'::json)::text
        FROM (
          SELECT
            id,
            json_build_object('zh', region_name_zh, 'en', region_name_en) AS "regionName",
            theater_key AS "theaterKey",
            json_build_object('zh', district_name_zh, 'en', district_name_en) AS "districtName",
            json_build_object('zh', country_zh, 'en', country_en) AS "country",
            adm0_iso3 AS "adm0Iso3",
            admin_region_name AS "adminRegionName",
            lat, lng,
            event_type AS "type",
            intensity,
            to_char(event_date, 'YYYY-MM-DD') AS "date",
            json_build_object(
              'civilianVerifiedMin', civilian_verified_min,
              'civilianInjuredMin', civilian_injured_min,
              'childrenEstimated', children_estimated,
              'elderlyEstimated', elderly_estimated,
              'missingEstimated', missing_estimated,
              'combatantVerifiedMin', combatant_verified_min,
              'displacedCount', displaced_count
            ) AS "casualties",
            estimated_daily_cost_usd AS "estimatedDailyCostUSD",
            credibility,
            sources,
            source_urls AS "sourceUrls",
            night_light_drop_percent AS "nightLightDropPercent",
            impact_radius_km AS "impactRadiusKm",
            media_attention_score AS "mediaAttentionScore",
            essential_prices AS "essentialPrices",
            json_build_object('zh', summary_zh, 'en', summary_en) AS "summary",
            civilian_stories AS "civilianStories",
            matched_aid_ids AS "matchedAidIds",
            event_date
          FROM conflict_events
          WHERE is_published = TRUE
        ) AS row_obj;
        """,
        env_vars,
    )
    aid_json = run_psql(
        """
        SELECT COALESCE(json_agg(row_obj), '[]'::json)::text
        FROM (
          SELECT
            id,
            json_build_object('zh', name_zh, 'en', name_en) AS "name",
            org_type AS "orgType",
            theater_key AS "theaterKey",
            json_build_object('zh', region_zh, 'en', region_en) AS "region",
            lat, lng,
            coverage_radius_km AS "coverageRadiusKm",
            verified_status AS "verifiedStatus",
            supplies,
            json_build_object('zh', transparency_zh, 'en', transparency_en) AS "transparencyNote",
            official_url AS "officialUrl",
            active_corridor_status AS "activeCorridorStatus"
          FROM aid_nodes WHERE is_published = TRUE
        ) AS row_obj;
        """,
        env_vars,
    )
    blackout_json = run_psql(
        """
        SELECT COALESCE(json_agg(row_obj), '[]'::json)::text
        FROM (
          SELECT
            id,
            json_build_object('zh', region_name_zh, 'en', region_name_en) AS "regionName",
            lat, lng,
            radius_km AS "radiusKm",
            severity,
            to_char(started_at, 'YYYY-MM-DD') AS "startedAt",
            affected_population_est AS "affectedPopulationEst",
            json_build_object('zh', note_zh, 'en', note_en) AS "note",
            source_url AS "sourceUrl"
          FROM blackout_zones WHERE is_published = TRUE
        ) AS row_obj;
        """,
        env_vars,
    )
    redline_json = run_psql(
        """
        SELECT COALESCE(json_agg(row_obj ORDER BY event_date DESC), '[]'::json)::text
        FROM (
          SELECT
            id,
            facility_type AS "facilityType",
            json_build_object('zh', name_zh, 'en', name_en) AS "name",
            json_build_object('zh', region_zh, 'en', region_en) AS "region",
            lat, lng,
            to_char(event_date, 'YYYY-MM-DD') AS "date",
            status,
            source,
            source_url AS "sourceUrl",
            json_build_object('zh', note_zh, 'en', note_en) AS "note",
            event_date
          FROM humanitarian_redlines WHERE is_published = TRUE
        ) AS row_obj;
        """,
        env_vars,
    )
    trends_json = run_psql(
        """
        SELECT COALESCE(json_agg(row_obj ORDER BY trend_date ASC), '[]'::json)::text
        FROM (
          SELECT
            to_char(trend_date, 'YYYY-MM-DD') AS "date",
            killed_daily AS "killedDaily",
            injured_daily AS "injuredDaily",
            killed_cumulative AS "killedCumulative",
            displaced_cumulative AS "displacedCumulative",
            trend_date
          FROM daily_trends
        ) AS row_obj;
        """,
        env_vars,
    )

    meta_obj = json.loads(meta_json)
    conflicts_arr = json.loads(conflicts_json)
    aid_arr = json.loads(aid_json)
    blackouts_arr = json.loads(blackout_json)
    redlines_arr = json.loads(redline_json)
    trends_arr = json.loads(trends_json)

    atomic_write_json(data_dir / "meta.json", meta_obj)
    atomic_write_json(data_dir / "conflicts.json", conflicts_arr)
    atomic_write_json(data_dir / "aid_nodes.json", aid_arr)
    atomic_write_json(data_dir / "blackouts.json", blackouts_arr)
    atomic_write_json(data_dir / "redlines.json", redlines_arr)
    if trends_arr:
        atomic_write_json(data_dir / "daily_trends.json", trends_arr)

    run_psql(
        f"""
        INSERT INTO publish_snapshots (
          data_mode, conflicts_count, aid_nodes_count, blackouts_count, redlines_count, output_dir
        ) VALUES (
          '{meta_obj.get("dataMode", "verified_live")}',
          {len(conflicts_arr)}, {len(aid_arr)}, {len(blackouts_arr)}, {len(redlines_arr)},
          '{str(data_dir).replace("'", "''")}'
        );
        """,
        env_vars,
    )
    print(f"[EXPORT OK] Exported verified snapshot to {data_dir}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Silent Pulse static JSON validator and exporter v2")
    parser.add_argument("--mode", choices=["check", "export"], default="check")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=Path("/opt/silent-pulse/web/dist/data"),
        help="Target static data directory",
    )
    parser.add_argument(
        "--env-file",
        type=Path,
        default=Path("/opt/silent-pulse/.env"),
        help="Path to PostgreSQL credentials .env file",
    )
    args = parser.parse_args()

    env_vars = load_env_file(args.env_file)
    json_summary = validate_static_json_dir(args.data_dir)
    print(f"[JSON CHECK OK] {args.data_dir}: {json_summary}")

    if env_vars.get("PGPASSWORD"):
        table_count = run_psql(
            "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';",
            env_vars,
        )
        print(f"[PG CHECK OK] silent_pulse tables={table_count}")
        if args.mode == "export":
            export_from_postgres(args.data_dir, env_vars)
    else:
        print("[INFO] No PGPASSWORD found in env file; skipped PostgreSQL query.")

    return 0


if __name__ == "__main__":
    sys.exit(main())

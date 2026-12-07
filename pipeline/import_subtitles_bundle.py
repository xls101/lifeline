#!/usr/bin/env python3
"""将 Mac 本地 Whisper 生成的多语种双语 WebVTT 字幕包写入 VPS PostgreSQL media_subtitles 与 media_evidence。"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import psycopg
from export_static_json import load_env_file


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--env-file", type=Path, default=Path("/opt/silent-pulse/.env"))
    args = parser.parse_args()

    items: list[dict[str, Any]] = json.loads(args.bundle.read_text(encoding="utf-8"))
    env_vals = load_env_file(args.env_file)
    dsn = (
        f"host={env_vals.get('PGHOST', '127.0.0.1')} "
        f"port={env_vals.get('PGPORT', '5432')} "
        f"dbname={env_vals.get('PGDATABASE', 'silent_pulse')} "
        f"user={env_vals.get('PGUSER', 'silent_pulse_user')} "
        f"password={env_vals.get('PGPASSWORD', '')}"
    )

    sub_rows = []
    ev_updates = []
    for item in items:
        mid = item["media_id"]
        meta_list = []
        for tr in item["tracks"]:
            sub_rows.append((mid, tr["lang"], tr["label"], bool(tr["isOriginal"]), tr["vtt"]))
            meta_list.append({"lang": tr["lang"], "label": tr["label"], "isOriginal": bool(tr["isOriginal"])})
        ev_updates.append((json.dumps(meta_list, ensure_ascii=False), mid))

    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.executemany(
                """
                INSERT INTO media_subtitles (media_id, lang_code, label, is_original, vtt_text)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (media_id, lang_code) DO UPDATE SET vtt_text = EXCLUDED.vtt_text, updated_at = NOW();
                """,
                sub_rows,
            )
            cur.executemany(
                "UPDATE media_evidence SET subtitles = %s::jsonb WHERE id = %s;",
                ev_updates,
            )
        conn.commit()
    print(f"[import-subtitles OK] upserted {len(sub_rows)} tracks across {len(ev_updates)} videos")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

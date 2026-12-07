#!/usr/bin/env python3
"""
为 Vite 构建产物（dist/）中的大体积文本及二进制文件预先生成最高压缩比 `.gz` 伴随文件，
配合 Nginx `gzip_static on;` 实现零 CPU 实时现压损耗与极速传输。
"""

from __future__ import annotations

import gzip
import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
TARGET_EXTS = {".js", ".css", ".html", ".svg", ".json", ".bin"}
MIN_BYTES = 1024


def precompress_dir(dist_dir: Path) -> tuple[int, int, int]:
    count = 0
    raw_sum = 0
    gz_sum = 0
    for path in sorted(dist_dir.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in TARGET_EXTS:
            continue
        raw = path.read_bytes()
        if len(raw) < MIN_BYTES:
            continue
        compressed = gzip.compress(raw, compresslevel=9, mtime=0)
        if len(compressed) >= int(len(raw) * 0.96):
            continue
        gz_path = path.with_name(path.name + ".gz")
        tmp_path = path.with_name(path.name + ".gz.tmp")
        tmp_path.write_bytes(compressed)
        os.replace(tmp_path, gz_path)
        st = path.stat()
        os.utime(gz_path, (st.st_atime, st.st_mtime))
        count += 1
        raw_sum += len(raw)
        gz_sum += len(compressed)
    return count, raw_sum, gz_sum


if __name__ == "__main__":
    dist = ROOT_DIR / "dist"
    if not dist.exists():
        raise SystemExit(f"dist directory not found: {dist}")
    n, r_tot, g_tot = precompress_dir(dist)
    ratio = (1.0 - (g_tot / max(1, r_tot))) * 100.0
    print(f"[precompress] generated {n} .gz files: {r_tot/1048576:.2f} MB -> {g_tot/1048576:.2f} MB (-{ratio:.1f}%)")

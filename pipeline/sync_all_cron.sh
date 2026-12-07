#!/usr/bin/env bash
set -euo pipefail

# 生命线 · Lifeline 增量全链路定时同步脚本（供 silent-pulse-sync.service 调用）
APP_DIR="/opt/silent-pulse"
DATA_DIR="${APP_DIR}/web/dist/data"
PY_BIN="${APP_DIR}/.venv/bin/python3"
[ -x "$PY_BIN" ] || PY_BIN="python3"

echo "[sync-all] 1/4 同步 IODA 断网遥测、UN HDX 与 OCHA FTS 实时统计..."
"$PY_BIN" "${APP_DIR}/pipeline/sync_live_sources.py" --data-dir "$DATA_DIR"

echo "[sync-all] 2/4 增量抓取多国开源现场影像实证元数据..."
"$PY_BIN" "${APP_DIR}/pipeline/sync_evidence_sources.py" || echo "[warn] sync_evidence_sources non-zero, continuing..."

echo "[sync-all] 3/4 对新入库视频执行真实语音识别与多语种字幕翻译..."
"$PY_BIN" "${APP_DIR}/pipeline/video_transcribe_translate.py" --limit 24 || echo "[warn] video_transcribe_translate skipped/partial"

echo "[sync-all] 4/4 重新压缩静态数据快照 .gz 供 Nginx gzip_static 零拷贝直出..."
if [ -f "${APP_DIR}/pipeline/precompress_dist.py" ]; then
  "$PY_BIN" - << 'PY'
from pathlib import Path
import sys
sys.path.insert(0, "/opt/silent-pulse/pipeline")
from precompress_dist import precompress_dir
n, r, g = precompress_dir(Path("/opt/silent-pulse/web/dist/data"))
print(f"[sync-all] precompressed {n} data files ({r} -> {g} B)")
PY
fi

echo "[sync-all] 全链路增量同步完成。"

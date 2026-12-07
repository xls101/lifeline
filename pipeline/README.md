# Silent Pulse 后台数据管道与 OSINT MCP 服务 v2

Silent Pulse 前端默认采用**纯静态解耦架构**：所有业务数据、365 天疫情曲线与 159 个省州边界多边形均位于 `public/data/`（部署后位于 `/opt/silent-pulse/web/dist/data/`），前端绝不直接暴露数据库凭证或 API Key。

---

## 目录结构

- `schema.sql`：PostgreSQL 独立库 `silent_pulse` 的完整建表与幂等增量迁移脚本（支持已有库安全 `ALTER ADD COLUMN IF NOT EXISTS`），包含 `raw_source_events`、`conflict_events`、`aid_nodes`、`blackout_zones`、`humanitarian_redlines`、`daily_trends`、`admin_severity_stats`、`publish_snapshots`。
- `sync_live_sources.py`：零外部 Python 依赖实时数据采集脚本：
  - **免 Key 实时遥测（直接上线即运行）**：直连 `Georgia Tech IODA /v2/outages/alerts`（网络断网与限流异常）与 `UN HDX CKAN package_search`（最新冲突与流离失所公共数据集），安全写入 `raw_source_events` 并原子更新 `meta.json` 中的 `lastSyncedAt` 与 `sourceFeeds` 状态。
  - **Key 可选扩展槽位**：在 `/opt/silent-pulse/.env` 配置 `RELIEFWEB_APPNAME`、`FIRMS_MAP_KEY`、`HDX_HAPI_APP_IDENTIFIER` 或 `UCDP_ACCESS_TOKEN` 后自动切换为对应已激活源的实时抓取。
- `export_static_json.py`：静态 JSON 完整性检查（`--mode check`）及从数据库导出全部已审核表（`--mode export`）到前端静态目录。
- `mcp_osint_server.py`：纯 Python 3.12 标准库实现的 Stdio MCP Server (`silent-pulse-osint-mcp`)，暴露以下工具供人道核验审校官 Agent 调用：
  - `list_pending_raw_events`
  - `cross_check_outage_and_thermal`
  - `verify_raw_event`
  - `trigger_atomic_export`

---

## 服务器数据库配置与定时运行

服务端凭证位于 `/opt/silent-pulse/.env`（权限 `0600`）：

```ini
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=silent_pulse
PGUSER=silent_pulse_user
PGPASSWORD=<强随机密码>
# 可选高阶实时扩展凭证：
# RELIEFWEB_APPNAME=
# FIRMS_MAP_KEY=
```

增量升级数据库结构：

```bash
set -a && source /opt/silent-pulse/.env && set +a
psql -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" -f /opt/silent-pulse/pipeline/schema.sql
python3 /opt/silent-pulse/pipeline/sync_live_sources.py --data-dir /opt/silent-pulse/web/dist/data
python3 /opt/silent-pulse/pipeline/export_static_json.py --mode check --data-dir /opt/silent-pulse/web/dist/data
```

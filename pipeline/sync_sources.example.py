#!/usr/bin/env python3
"""
Silent Pulse 多源人道与开源情报（OSINT）同步采集示例骨架
-------------------------------------------------------------------
本文件展示如何对接五大公开人道/遥感数据源，并将原始记录写入 PostgreSQL
`raw_source_events` 暂存表，供自定义 MCP Server（如 `silent-pulse-osint-mcp`）
辅助进行多源交叉核验及人工签发后，再由 `export_static_json.py` 生成静态 JSON。

重要伦理与合规约束：
1. 仅采集公开人道通报、卫星热异常及通信连通率遥测数据，绝不爬取受限个人隐私。
2. 未经多源互证（或卫星+地面通报双重校验）的数据严禁直接设为 is_published = TRUE。
"""

from __future__ import annotations

import json
import urllib.request
from datetime import datetime, timezone
from typing import Any


# ---------------------------------------------------------------------------
# 1. UN OCHA ReliefWeb API v1（灾情通报、人道物资走廊、NGO 响应简报）
#    文档: https://apidoc.reliefweb.int/
# ---------------------------------------------------------------------------
def fetch_reliefweb_reports(appname: str = "silent-pulse-observatory", limit: int = 20) -> list[dict[str, Any]]:
    url = f"https://api.reliefweb.int/v1/reports?appname={appname}&limit={limit}&preset=latest"
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    return payload.get("data", [])


# ---------------------------------------------------------------------------
# 2. UN HDX HAPI（Humanitarian Data Exchange API，流离失所/粮食安全/人道需求指标）
#    文档: https://hapi.humdata.org/docs
# ---------------------------------------------------------------------------
def build_hdx_hapi_url(app_identifier: str, location_code: str = "SDN") -> str:
    # 建议先在 HDX 申请免费 app_identifier 并通过 base64 编码传入
    return (
        "https://hapi.humdata.org/api/v1/affected-people/idps"
        f"?app_identifier={app_identifier}&location_code={location_code}&output_format=json&limit=50"
    )


# ---------------------------------------------------------------------------
# 3. ACLED API（武装冲突地点与事件数据集 —— 仅用于结构化历史坐标与最低口径参考）
#    文档: https://apidocs.acleddata.com/
# ---------------------------------------------------------------------------
def build_acled_query(api_key: str, email: str, iso_code: int = 729) -> str:
    # 需申请合法研究/公益 API Key；筛选 civilian-targeting 事件并严格降噪
    return (
        "https://api.acleddata.com/acled/read"
        f"?key={api_key}&email={email}&iso={iso_code}&event_type=Violence%20against%20civilians&limit=100"
    )


# ---------------------------------------------------------------------------
# 4. NASA FIRMS API（近实时卫星热异常/火点监测 —— 用于辅助印证大型爆炸/焚毁事件）
#    文档: https://firms.modaps.eosdis.nasa.gov/api/
# ---------------------------------------------------------------------------
def build_nasa_firms_url(map_key: str, bbox: str = "22,10,38,18", days: int = 3) -> str:
    # bbox 格式: west,south,east,north；数据源可选 VIIRS_SNPP_NRT
    return f"https://firms.modaps.eosdis.nasa.gov/api/area/csv/{map_key}/VIIRS_SNPP_NRT/{bbox}/{days}"


# ---------------------------------------------------------------------------
# 5. Georgia Tech IODA API（全球互联网中断与信息黑洞遥测）
#    文档: https://api.ioda.inetintel.cc.gatech.edu/v2/
# ---------------------------------------------------------------------------
def build_ioda_outage_url(country_code: str = "SD", hours_ago: int = 48) -> str:
    now_ts = int(datetime.now(timezone.utc).timestamp())
    from_ts = now_ts - hours_ago * 3600
    return (
        "https://api.ioda.inetintel.cc.gatech.edu/v2/outages/events"
        f"?entityType=country&entityCode={country_code}&from={from_ts}&until={now_ts}"
    )


# ---------------------------------------------------------------------------
# 6. 与自定义 MCP Server（silent-pulse-osint-mcp）协同的人工复核工作流示例
# ---------------------------------------------------------------------------
"""
推荐演进路线（Human-in-the-Loop + MCP 辅助核验）：
  [外部源 API] --> sync_sources.py 写入 PostgreSQL raw_source_events (pending_review)
        │
        ▼
  [MCP Server: silent-pulse-osint-mcp]
    提供只读工具给审核员 Agent：
      - list_pending_events(): 拉取待核验热点
      - cross_check_satellite_and_ioda(lat, lng, date): 自动比对 NASA FIRMS 火点与 IODA 断网窗口
      - match_nearest_verified_aid(lat, lng): 匹配 300km 内真实可用的 MSF/ICRC 医疗通道
      - stage_verified_event(event_id, reviewer_note): 写入审核建议
        │
        ▼
  [人工最终确认] --> 更新 conflict_events.is_published = TRUE
        │
        ▼
  [export_static_json.py --mode export] --> 原子更新 Nginx /opt/silent-pulse/web/dist/data/*.json
"""

if __name__ == "__main__":
    print("This is an integration scaffolding template. See pipeline/README.md for setup steps.")

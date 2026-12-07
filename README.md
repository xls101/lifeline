# 生命线 · Lifeline

**全球战争平民见证与离线避险生命线**  
*Global Civilian Witness, 1:1 Spatial Casualty Documentation & Zero-Upload Humanitarian Survival Lifeline*

[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)](./package.json)
[![React](https://img.shields.io/badge/React-18-61dafb.svg)](./package.json)
[![MapLibre GL](https://img.shields.io/badge/WebGL2-MapLibre%20GL-orange.svg)](./package.json)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20%2B%20PostgreSQL%2017-009688.svg)](./pipeline/evidence_api.py)

> **伦理与克制声明**：本项目并非“军事沙盘”或实时交火推送工具，而是一座以**同理心尺度映射 × 人道红线守护 × 平民避险实用工具**为核心的公共数字纪念馆与应急指南平台。所有坐标与数字均来自公开人道机构与卫星评估档案，并对在用平民庇护所执行 ≥ 550m OPSEC 坐标脱敏保护；浏览器端定位与避险计算坚持**零第三方位置上报**策略。

---

## 核心特性 / Key Features

- **1:1 真实建筑/路网约束 WebGL2 生命点云（[pointCloudLayer.ts](./src/utils/pointCloudLayer.ts)）**
  - 按 `12B/点` 紧缩二进制流渲染数十万级核验遇难与受伤个体点阵；基于 OpenFreeMap 真实建筑多边形、住宅聚落与道路走廊权重采样，而非粗放高斯圆形。
  - 双 VBO 分离（遇难 / 受伤按需独立上传）+ 基于屏幕边界框的事件区间 `gl.drawArrays` 裁剪 + 350m 邻域纯本地点击溯源分解统计（成人 / 儿童 / 老人 / 失联 / 伤者）。
- **Apple Maps 级矢量与 3D 精密制图（[mapAppleStyle.ts](./src/utils/mapAppleStyle.ts)）**
  - 支持 **3D 地球全览 / 3D 精细街区建筑 / 2D 正射测绘** 与 **精密暗夜 / Apple 日光写实 / 高分卫星 3D 路网** 三态切换；`lowPowerMode` 自动降档 DPR 并隐藏 3D 阴影/挤出建筑以保障低配设备流畅度。
- **全时空现场实拍档案 & 双语字幕流媒体（[evidence_api.py](./pipeline/evidence_api.py)）**
  - 支持照片、360° 等距柱状球面全景图（WebGL2 逆映射交互视角）与带双语 `.vtt` 字幕的视频；默认启用高危创伤画面模糊保护（Graphic Impact Guard）。
  - 视频代理原生支持 **HTTP `206 Partial Content` 分片拖动** 与 Nginx `X-Accel-Redirect` 内核零拷贝。
- **零上报街区避险路由 & 全离线生存套件（[osm_router.py](./pipeline/osm_router.py)、[offlineTiles.ts](./src/utils/offlineTiles.ts)、[offlineCache.ts](./src/utils/offlineCache.ts)）**
  - 基于本地缓存 OpenFreeMap z14 矢量路网执行避开毁伤红线与信息黑洞区的 A* 步行/车行撤离规划，支持进程级路网图与结果 LRU 缓存。
  - 集成极轻量 `/#/sos` 紧急纯静态应急频道、一键伪装切换（`Esc` 优先关闭已开弹窗，无弹窗时无痕切入本地笔记屏且零重载恢复）、单文件 HTML 手册导出与 `spofm://` 离线街区矢量瓦片缓存包。
- **9 国语言（含阿拉伯语 RTL）与实时开源遥测联动**
  - 自动整合 **Georgia Tech IODA**（断网/BGP 异常实时映射至地图黑洞圈）、**UN HDX** 与 **OCHA FTS** 数据集；基于 `meta.json` 版本戳直读 IndexedDB 缓存。

---

## 目录结构 / Architecture

```text
.
├── src/
│   ├── App.tsx                       # 路由分流 (#/sos 轻量通道) + 弹窗感知伪装屏护栏
│   ├── components/
│   │   ├── MainObservatory.tsx       # 主观测台状态编排 + ResizeObserver 安全区测量 + IODA 联动
│   │   ├── MapLibreObservatory.tsx   # WebGL2 MapLibre 引擎 + spofm:// 离线协议 + 图钉加载
│   │   ├── ControlHub.tsx            # 左侧 4 组收纳式控制抽屉
│   │   ├── ConflictDrawer.tsx        # 右侧战区案卷详情、比例尺对照、夜间灯光对比
│   │   ├── TimelineSparklineDock.tsx # 底部时间轴波形与防抖回放器
│   │   ├── AidCenterModal.tsx        # 避险路由、多语求救闪卡、离线瓦片/手册打包
│   │   ├── FieldEvidenceModal.tsx    # 实拍图片/双语视频/WebGL2 360° 全景查看器
│   │   ├── SettingsModal.tsx         # 简约/专业模式、9 国语言、底图与安全设置
│   │   ├── SosChannel.tsx            # 零重依赖纯离线 /#/sos 生存指南通道
│   │   └── PanicScreen.tsx           # 本地学习笔记伪装屏
│   └── utils/
│       ├── pointCloudLayer.ts        # 12B/点 WebGL2 双缓冲与视口裁剪 CustomLayer
│       ├── mapAppleStyle.ts          # 暗夜 / 日光 / 卫星 3D 矢量制图样式系统
│       ├── offlineCache.ts           # 基于版本戳秒读的 IndexedDB + Workbox SW 管理器
│       ├── offlineTiles.ts           # spofm:// 矢量瓦片同源缓存与离线下载器
│       ├── dataService.ts            # 静态主包/点云/地理搜索/安全路线数据接口
│       └── offlineHandbook.ts        # 零外链单文件 HTML 生存手册生成器
├── public/data/                      # 默认离线可用的精简/完整静态快照与 1:1 .bin 点云流
├── pipeline/
│   ├── evidence_api.py               # FastAPI 空间与多媒体服务（连接池 / LRU / 206 视频流）
│   ├── osm_router.py                 # OSM z14 街道路网 A* 路由引擎（含进程级图缓存）
│   ├── build_v4_pointcloud.py        # 基于真实建筑与 UNOSAT 权重的 1:1 点云生成器
│   ├── sync_live_sources.py          # IODA / HDX / OCHA FTS 免 Key 实时同步管道
│   ├── sync_evidence_sources.py      # Wikimedia / Archive / UNOSAT 现场影像增量同步与 pHash 去重
│   ├── video_transcribe_translate.py # faster-whisper 真实口语识别与多语 VTT 字幕生成
│   ├── precompress_dist.py           # 构建期一键预生成 .gz 伴随文件供 Nginx 零 CPU 直出
│   ├── sync_all_cron.sh              # 增量同步 + 字幕生成 + 预压缩总控脚本
│   ├── schema.sql                    # PostgreSQL 17 幂等建表脚本
│   └── mvt_decode.py                 # 零第三方依赖纯 Python Protobuf MVT (.pbf) 解码器
└── deploy/
    └── silent-pulse.nginx.conf       # 生产 Nginx 配置模板 (gzip_static / X-Accel / HTTPS)
```

---

## 快速开始 / Quick Start

### 1. 前端本地运行与构建（开箱即用，自带 `public/data/` 完整快照）

```bash
npm install
npm run dev
```

生产构建（含 TypeScript 校验、Vite 打包及自动 `.gz` 预压缩）：

```bash
npm run typecheck
npm run build
```

### 2. 后端空间接口与数据管道部署（可选，解锁全量 1,200+ 实拍媒体库与实时路网路由）

```bash
cp .env.example .env
# 编辑 .env 填入 PostgreSQL 连接信息 PGHOST / PGDATABASE / PGUSER / PGPASSWORD

python3 -m venv .venv
source .venv/bin/activate
pip install -r pipeline/requirements.txt

# 初始化 PostgreSQL 表结构并导出静态数据
set -a && source .env && set +a
psql -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" -f pipeline/schema.sql

# 启动核心空间 API (默认监听 127.0.0.1:8090)
uvicorn evidence_api:app --app-dir pipeline --host 127.0.0.1 --port 8090 --workers 2
```

推荐配合 [deploy/silent-pulse.nginx.conf](./deploy/silent-pulse.nginx.conf) 配置生产反向代理（推荐启用域名 HTTPS + HTTP/2，可完整激活 Workbox Service Worker 离线接管与浏览器原生高精度 GPS 定位）。

---

## 数据来源与许可证 / Data Sources & License

- 地图矢量与路网：`OpenFreeMap` / `OpenStreetMap contributors`
- 影像与损伤评估：`Esri World Imagery`、`UNOSAT`、`Wikimedia Commons`、`Internet Archive`
- 实时遥测与统计口径：`Georgia Tech IODA`、`UN OCHA` / `HDX` / `FTS`
- 代码许可证：[MIT License](./LICENSE)

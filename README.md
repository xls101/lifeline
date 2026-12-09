# Lifeline · 生命线

**Global Civilian Humanitarian Observatory — 1:1 WebGL2 Casualty Point Cloud, 3D Urban Relief & Local-First Aid Routing.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-xls101.github.io%2Flifeline-10b981?style=for-the-badge&logo=googlechrome&logoColor=white)](https://xls101.github.io/lifeline/)
[![CI](https://img.shields.io/github/actions/workflow/status/xls101/lifeline/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/xls101/lifeline/actions/workflows/ci.yml)
[![Pages Deploy](https://img.shields.io/github/actions/workflow/status/xls101/lifeline/pages.yml?branch=main&label=Pages&style=flat-square)](https://github.com/xls101/lifeline/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square&logo=typescript&logoColor=white)](./package.json)
[![WebGL2 + MapLibre](https://img.shields.io/badge/WebGL2-MapLibre%20GL-orange?style=flat-square)](./package.json)

🌐 **[Launch Live Demo (Static Zero-Backend Edition)](https://xls101.github.io/lifeline/)** · [Engineering Highlights](#-core-engineering-highlights) · [Quick Start](#-quick-start) · [简体中文说明](#-中文简介)

<div align="center">
  <img src="./docs/screenshots/lifeline-demo.gif" alt="Lifeline 3D Globe to Gaza 3D Relief & Apple Daylight Live Demo" width="840" />
  <br />
  <sub>Real-time WebGL2 transition: 3D planetary globe → building-weighted 1:1 casualty point cloud → Apple Daylight relief &amp; offline safe routing.</sub>
</div>

<br />

<div align="center">
  <img src="./docs/screenshots/hero-globe.png" alt="Lifeline 3D Planetary Humanitarian Observatory" width="900" />
  <br />
  <sub>Interactive 3D Globe overview with synchronized WebGL2 humanitarian clusters, timeline evolution, and live blackout telemetry.</sub>
</div>

---

## Visual Showcase

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/gaza-street-3d.png" alt="Lifeline Dark 3D Urban Relief and 1:1 Point Cloud" />
      <br />
      <sub><b>Obsidian 3D Urban Relief</b> — Building-weighted 1:1 WebGL2 casualty point cloud & geocoded evidence pins.</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/apple-day-theme.png" alt="Lifeline Apple Daylight Map Theme" />
      <br />
      <sub><b>Apple Daylight Cartography</b> — High-contrast daylight vector relief with 3D buildings, clinics & transit corridors.</sub>
    </td>
  </tr>
</table>

---

## Why Lifeline?

> **Ethical & Humanitarian Guardrail**: Lifeline is **not** a tactical warfare simulator or combat tracker. It is a public digital memorial and civilian survival toolkit built around **human-scale empathy**, **red-line visibility**, and **zero-telemetry emergency utility**. All figures come from public humanitarian reports and satellite assessments; shelter coordinates undergo ≥ 550m OPSEC fuzzing, and client location / evacuation routing run strictly on-device with zero third-party location uploads.

---

## Core Engineering Highlights

- **1:1 Building & Road-Weighted WebGL2 Casualty Point Cloud** ([`pointCloudLayer.ts`](./src/utils/pointCloudLayer.ts))
  - Packs verified fatalities and injuries into compact **12-byte/vertex** binary buffers mapped onto real OpenFreeMap building footprints, settlements, and road corridors rather than coarse Gaussian blobs.
  - Dual VBO architecture + viewport bounding-box `gl.drawArrays` culling + instant **350m local neighborhood causal breakdown** (adults / children / missing / injured) computed completely locally on click.
- **High-Precision 3D Vector Cartography** ([`mapAppleStyle.ts`](./src/utils/mapAppleStyle.ts))
  - Seamless switching across **3D Globe**, **3D Street Relief**, and **2D Orthographic** projections paired with **Obsidian Apple-Detail**, **Apple Daylight**, and **Satellite 3D Roadway** styles. Adaptive `lowPowerMode` scales DPR and hides expensive 3D shadows on constrained devices.
- **Bilingual Field Media Archive & 360° WebGL2 Panorama Viewer** ([`FieldEvidenceModal.tsx`](./src/components/FieldEvidenceModal.tsx), [`evidence_api.py`](./pipeline/evidence_api.py))
  - Supports grounded photography, equirectangular 360° panoramas with GPU inverse projection, and dual-language `.vtt` subtitled video (`HTTP 206` byte-range seeking + `X-Accel-Redirect`), protected by default Graphic Impact blur guards.
- **Zero-Upload Safe Routing & Full-Offline Survival Kit** ([`osm_router.py`](./pipeline/osm_router.py), [`offlineTiles.ts`](./src/utils/offlineTiles.ts), [`offlineHandbook.ts`](./src/utils/offlineHandbook.ts))
  - Local A* street-graph routing over cached OSM z14 networks avoiding redlines and IODA blackout circles, alongside an ultra-light `/#/sos` route, single-file offline HTML emergency handbook generator, `spofm://` tile packager, and instant **Study-Notes Disguise Screen** (`Esc` closes open modals first; `Shift + Esc` switches immediately without reload).
- **9 Languages Including Arabic RTL + Auto-Detection** ([`settingsStore.ts`](./src/utils/settingsStore.ts), [`multilingualPack.ts`](./src/i18n/multilingualPack.ts))
  - Automatically detects visitor browser language (or `?lang=en|zh|zh-TW|ar|uk|ru|fr|es|my`) and integrates open telemetry from **Georgia Tech IODA**, **UN HDX**, and **UN OCHA FTS**.

---

## Architecture

```text
.
├── src/
│   ├── App.tsx                       # Route splitter (#/sos survival channel) & Esc panic-screen guard
│   ├── components/
│   │   ├── MainObservatory.tsx       # Main observatory state, responsive safe-area layout & IODA sync
│   │   ├── MapLibreObservatory.tsx   # WebGL2 MapLibre engine, spofm:// cache & cluster pins
│   │   ├── ControlHub.tsx            # Left 4-group collapsible navigation drawer
│   │   ├── ConflictDrawer.tsx        # Theater dossier, scale analogies & nightlight comparisons
│   │   ├── TimelineSparklineDock.tsx # Cumulative timeline scrubber & debounced playback
│   │   ├── AidCenterModal.tsx        # Safe routing, bilingual SOS flashcard & offline exports
│   │   ├── FieldEvidenceModal.tsx    # Photo, VTT video & WebGL2 360° panorama viewer
│   │   ├── SettingsModal.tsx         # Lite/Pro modes, 9 languages, base themes & privacy controls
│   │   ├── SosChannel.tsx            # Zero-dependency /#/sos offline survival guide
│   │   └── PanicScreen.tsx           # Instant local study-notes disguise view
│   └── utils/
│       ├── pointCloudLayer.ts        # 12B/vertex WebGL2 dual-VBO custom layer with spatial culling
│       ├── mapAppleStyle.ts          # Obsidian / Daylight / Satellite 3D vector theme system
│       ├── offlineCache.ts           # Version-stamped IndexedDB + Workbox SW cache manager
│       ├── offlineTiles.ts           # spofm:// local tile cache & GitHub Pages static fallback
│       ├── dataService.ts            # Static bundle / pointcloud / geocoding / route clients
│       └── offlineHandbook.ts        # Zero-dependency single-file HTML emergency manual exporter
├── public/data/                      # Self-contained snapshot & 1:1 .bin point cloud datasets
├── pipeline/
│   ├── evidence_api.py               # FastAPI spatial & HTTP 206 media server (PG pool + LRU)
│   ├── osm_router.py                 # OSM z14 road-graph A* evacuation router
│   ├── build_v4_pointcloud.py        # Building/UNOSAT-weighted 1:1 point cloud compiler
│   ├── sync_live_sources.py          # Keyless Georgia Tech IODA / HDX / OCHA FTS ingester
│   ├── sync_evidence_sources.py      # Wikimedia / Internet Archive / UNOSAT sync + pHash dedup
│   ├── video_transcribe_translate.py # faster-whisper speech-to-VTT subtitle pipeline
│   ├── precompress_dist.py           # Pre-generates .gz sidecars for Nginx zero-CPU serving
│   ├── schema.sql                    # PostgreSQL 17 idempotent schema
│   └── mvt_decode.py                 # Pure-Python Protobuf Mapbox Vector Tile (.pbf) decoder
├── .github/workflows/
│   ├── ci.yml                        # TypeScript check, Vite production build & Python compile CI
│   └── pages.yml                     # Zero-backend static demo deployment to GitHub Pages
└── deploy/
    └── silent-pulse.nginx.conf       # Production Nginx config (gzip_static / X-Accel / HTTPS)
```

---

## Quick Start

### 1. Frontend Only (Zero Backend Required — Runs Directly with Bundled Snapshots)

```bash
npm install
npm run dev
```

Production build (includes TypeScript typecheck, Vite bundling, PWA precache & `.gz` precompression):

```bash
npm run typecheck
npm run build
```

### 2. Full Backend Spatial API & Data Pipeline (Optional — Unlocks 1,200+ Live Media & Full Street A* Routing)

```bash
cp .env.example .env
# Edit .env with your PostgreSQL credentials: PGHOST / PGDATABASE / PGUSER / PGPASSWORD

python3 -m venv .venv
source .venv/bin/activate
pip install -r pipeline/requirements.txt

set -a && source .env && set +a
psql -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" -f pipeline/schema.sql

uvicorn evidence_api:app --app-dir pipeline --host 127.0.0.1 --port 8090 --workers 2
```

For production deployments behind HTTPS (enabling Workbox full-offline takeover and native browser geolocation), see [`deploy/silent-pulse.nginx.conf`](./deploy/silent-pulse.nginx.conf).

---

## 中文简介

**生命线 · Lifeline** 是一座聚焦于**全球平民战争代价纪念、人道红线守护与零上报离线避险**的开源 WebGL2 空间数字观测站：

- **1:1 建筑与路网约束点云**（[`pointCloudLayer.ts`](./src/utils/pointCloudLayer.ts)）：按 `12B/点` 紧凑二进制流渲染，基于 OpenFreeMap 真实建筑轮廓与道路权重采样，支持 350m 邻域纯本地点击溯源分析。
- **精细 3D 矢量与日光/暗夜三态底图**（[`mapAppleStyle.ts`](./src/utils/mapAppleStyle.ts)）：支持 3D 地球全览、3D 建筑街区与 2D 正射自由切换，低功耗模式自动降档保护帧率。
- **零上报街区避险与离线生存包**：支持本地 A* 绕行路网规划、`spofm://` 街区离线瓦片打包、纯静态 `/#/sos` 求生频道、单文件 HTML 手册导出与 `Shift + Esc` 无痕学习笔记伪装屏。
- **在线体验**：直接访问零后端静态演示版 **[xls101.github.io/lifeline](https://xls101.github.io/lifeline/)**（支持通过浏览器语言或 `?lang=zh` / `?lang=en` 切换 9 国语言）。

---

## Data Sources & License

- **Base Vector Maps & Road Networks**: OpenFreeMap / OpenStreetMap contributors
- **Satellite Imagery & Damage Assessments**: Esri World Imagery, UNOSAT, Wikimedia Commons, Internet Archive
- **Outage & Humanitarian Telemetry**: Georgia Tech IODA, UN OCHA / HDX / FTS
- **Code License**: [MIT License](./LICENSE)

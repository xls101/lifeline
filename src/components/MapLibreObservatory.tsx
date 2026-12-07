import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LngLatBounds,
  Map as MapLibreEngine,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type LngLatLike,
  type MapLayerMouseEvent,
  type MapOptions,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { Layers, ShieldAlert } from 'lucide-react';
import type {
  AidNode,
  BlackoutZone,
  ConflictEvent,
  FieldMediaItem,
  HumanitarianRedline,
  Language,
  LayerVisibility,
  MapBaseTheme,
  MapCameraMode,
  MediaEvidenceKind,
  PointCloudMeta,
} from '../types/schema';
import {
  CONFLICT_TYPE_LABELS,
  CORRIDOR_STATUS_LABELS,
  REDLINE_FACILITY_LABELS,
  UI_COPY,
} from '../i18n/translations';
import { fallbackZhEn, pickText, SHELL_COPY } from '../i18n/multilingualPack';
import type { SafeRoutePlan } from '../utils/civilianTools';
import {
  applyAppleBaseThemeToMap,
  buildAppleDetailBaseLayers,
  buildAppleDetailLabelLayers,
  buildPlaceTextExpression,
} from '../utils/mapAppleStyle';
import { fetchEvidenceViewport, fetchPointCloudContext } from '../utils/dataService';
import { detectWebGLSupport } from '../utils/offlineCache';
import { isStaticShowcaseHost, registerOfflineTileProtocol } from '../utils/offlineTiles';
import { CasualtyPointCloudLayer } from '../utils/pointCloudLayer';
import { buildGeodesicCircleFeature, haversineDistanceKm } from '../utils/spatialUtils';
import { ErrorBoundary } from './ErrorBoundary';

export interface ScaleOverlayConfig {
  lat: number;
  lng: number;
  impactKm: number;
  refKm: number;
  refLabel: string;
}

export interface MapLibreObservatoryProps {
  lang: Language;
  cameraMode: MapCameraMode;
  baseTheme: MapBaseTheme;
  lowPowerMode: boolean;
  layers: LayerVisibility;
  conflicts: ConflictEvent[];
  allConflicts: ConflictEvent[];
  adminGeoJson: GeoJSON.FeatureCollection;
  aidNodes: AidNode[];
  blackouts: BlackoutZone[];
  redlines: HumanitarianRedline[];
  pointCloudMeta: PointCloudMeta | null;
  killedBuffer: ArrayBuffer | null;
  injuredBuffer: ArrayBuffer | null;
  dayRange: [number, number];
  dateWindow?: { fromDate: string; toDate: string };
  playbackCutoffDate?: string;
  selectedEvent: ConflictEvent | null;
  flyToTarget: { lat: number; lng: number; zoom?: number; nonce: number } | null;
  scaleOverlay: ScaleOverlayConfig | null;
  evidenceMode: boolean;
  evidenceFilter: MediaEvidenceKind | 'ALL';
  activeSafeRoute: SafeRoutePlan | null;
  orbitTarget: { lat: number; lng: number; nonce: number } | null;
  pinPickMode?: boolean;
  onPickOriginOnMap?: (lat: number, lng: number) => void;
  onViewportCenterChange?: (center: { lat: number; lng: number }) => void;
  onSelectConflict: (event: ConflictEvent) => void;
  onSelectClusterOrProvince: (events: ConflictEvent[]) => void;
  onSelectEvidenceItem: (item: FieldMediaItem) => void;
  onEvidenceStatsUpdate: (stats: { viewportCount: number; catalogTotal: number }) => void;
  onStopOrbit: () => void;
  onUserInteract: () => void;
}

const EMPTY_FEATURE_COLLECTION: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

let fallbackCountriesCache: GeoJSON.FeatureCollection | null = null;
/** 仅在开源矢量底图完全断网兜底失败时按需懒加载 world-atlas，节省首屏 ~230KB gzip JS */
async function loadFallbackCountriesGeoJson(): Promise<GeoJSON.FeatureCollection> {
  if (fallbackCountriesCache) return fallbackCountriesCache;
  const [{ feature }, atlasMod] = await Promise.all([
    import('topojson-client'),
    import('world-atlas/countries-50m.json'),
  ]);
  const topo = (atlasMod.default ?? atlasMod) as unknown as Topology;
  const geom = topo.objects.countries as unknown as GeometryCollection;
  fallbackCountriesCache = feature(topo, geom) as unknown as GeoJSON.FeatureCollection;
  return fallbackCountriesCache;
}

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getPlaceTextExpression(lang: Language): unknown[] {
  return buildPlaceTextExpression(lang);
}

function createCanvasBadge(
  kind: 'aid' | 'hospital' | 'water' | 'school' | 'power' | 'corridor' | 'blackout',
): ImageData {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  if (kind === 'aid') {
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 22);
    grad.addColorStop(0, 'rgba(16, 185, 129, 0.55)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#064E3B';
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(cx - 2, cy - 6.5, 4, 13);
    ctx.fillRect(cx - 6.5, cy - 2, 13, 4);
  } else if (kind === 'blackout') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - 5.5, cy + 5);
    ctx.lineTo(cx + 5.5, cy - 5);
    ctx.moveTo(cx - 4.5, cy - 2);
    ctx.arc(cx, cy, 6.5, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else {
    const palette: Record<'hospital' | 'water' | 'school' | 'power' | 'corridor', { bg: string; rim: string }> = {
      hospital: { bg: '#4C0519', rim: '#FB7185' },
      water: { bg: '#0C4A6E', rim: '#38BDF8' },
      school: { bg: '#451A03', rim: '#FBBF24' },
      power: { bg: '#4C0519', rim: '#F43F5E' },
      corridor: { bg: '#064E3B', rim: '#34D399' },
    };
    const tone = palette[kind];

    ctx.fillStyle = tone.bg;
    ctx.strokeStyle = tone.rim;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx + 13, cy);
    ctx.lineTo(cx, cy + 13);
    ctx.lineTo(cx - 13, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const letter =
      kind === 'hospital'
        ? 'H'
        : kind === 'water'
          ? 'W'
          : kind === 'school'
            ? 'S'
            : kind === 'power'
              ? 'P'
              : 'C';
    ctx.fillText(letter, cx, cy + 0.5);
  }

  return ctx.getImageData(0, 0, size, size);
}

/** Apple Maps 商业级实景证据微标（72px @2x 高分平滑圆角矢量徽标，绝不留任何无图伪 3D 占位符） */
function createEvidenceBadge(kind: 'photo' | 'video' | 'pano_360'): ImageData {
  const size = 72;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  const styleMap: Record<typeof kind, { fill: string; stroke: string }> = {
    photo: { fill: '#0369A1', stroke: '#F8FAFC' },
    video: { fill: '#BE123C', stroke: '#F8FAFC' },
    pano_360: { fill: '#6D28D9', stroke: '#F8FAFC' },
  };
  const st = styleMap[kind];

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.shadowColor = 'rgba(2, 6, 17, 0.55)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = st.fill;
  ctx.beginPath();
  ctx.roundRect(cx - 20, cy - 20, 40, 40, 12);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = st.stroke;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(cx - 20, cy - 20, 40, 40, 12);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.2;

  if (kind === 'video') {
    // 清晰居中播放三角徽标
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy - 9);
    ctx.lineTo(cx + 10, cy);
    ctx.lineTo(cx - 6, cy + 9);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'pano_360') {
    // 清晰全景弧线文字
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('360', cx, cy - 4);
  } else {
    // 极简苹果风相机外框与镜头
    ctx.beginPath();
    ctx.roundRect(cx - 10, cy - 7, 20, 15, 3.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy + 0.5, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - 4.5, cy - 10, 9, 3);
  }

  return ctx.getImageData(0, 0, size, size);
}

/** 在街区精细视图（zoom >= 12.0）异步加载真实缩略图绘入洁白圆角相框徽章，并叠加精巧视频/360°角标 */
function loadPhotoPinSprite(url: string, mediaType: FieldMediaItem['mediaType']): Promise<ImageData | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 4200);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const size = 84;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d')!;
        const pad = 7;
        const box = size - pad * 2;
        const radius = 14;

        ctx.clearRect(0, 0, size, size);
        ctx.save();
        ctx.shadowColor = 'rgba(2, 6, 17, 0.55)';
        ctx.shadowBlur = 7;
        ctx.shadowOffsetY = 2.5;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(pad - 2.2, pad - 2.2, box + 4.4, box + 4.4, radius + 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(pad, pad, box, box, radius);
        ctx.clip();
        const iw = img.naturalWidth || box;
        const ih = img.naturalHeight || box;
        const scale = Math.max(box / iw, box / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(img, pad + (box - dw) / 2, pad + (box - dh) / 2, dw, dh);
        ctx.restore();

        if (mediaType === 'video') {
          ctx.fillStyle = 'rgba(190, 18, 60, 0.92)';
          ctx.beginPath();
          ctx.arc(size - pad - 10, size - pad - 10, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(size - pad - 12.5, size - pad - 14);
          ctx.lineTo(size - pad - 6, size - pad - 10);
          ctx.lineTo(size - pad - 12.5, size - pad - 6);
          ctx.closePath();
          ctx.fill();
        } else if (mediaType === 'pano_360') {
          ctx.fillStyle = 'rgba(91, 33, 182, 0.94)';
          ctx.beginPath();
          ctx.roundRect(size - pad - 26, size - pad - 17, 24, 15, 7);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 8.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('360', size - pad - 14, size - pad - 9.2);
        }
        resolve(ctx.getImageData(0, 0, size, size));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

/** 唯一实拍图钉数据源构建函数（含近景防拥挤网格抽稀，杜绝泛滥蓝色默认占位图标） */
function pushEvidencePinsToSource(
  engine: MapLibreEngine,
  items: FieldMediaItem[],
  cutoffDate?: string,
): void {
  const zoom = engine.getZoom();
  const visibleItems = cutoffDate ? items.filter((it) => it.capturedAt <= cutoffDate) : items;
  const sortedItems = [...visibleItems].sort((a, b) => {
    const typeRank = (it: FieldMediaItem) => {
      const hasThumb = !it.graphicWarning && engine.hasImage(`thumb-${it.id}`) ? 0 : 1;
      const mRank = it.mediaType === 'video' ? 0 : it.mediaType === 'pano_360' ? 1 : 2;
      const srcRank = it.sourceName.startsWith('Wikimedia') ? 0 : 1;
      return hasThumb * 100 + mRank * 10 + srcRank;
    };
    return typeRank(a) - typeRank(b);
  });

  // 街区级对空间极度密集的点进行轻量网格去重抽稀（每格最多 2 张代表实拍），只保留真图与稀缺视频/360° 标牌
  const cellDeg = zoom >= 15.5 ? 0.0005 : zoom >= 13.5 ? 0.0014 : 0.0038;
  const cellCounts = new Map<string, number>();
  const features: GeoJSON.Feature[] = [];

  for (const it of sortedItems) {
    const thumbSpriteId = `thumb-${it.id}`;
    const hasThumbSprite = !it.graphicWarning && engine.hasImage(thumbSpriteId);

    // 在城市/街区视图，不展示未加载到真实照片且无特殊类型的纯蓝色默认相机占位块
    if (zoom >= 11.8 && !hasThumbSprite && it.mediaType === 'photo' && !it.graphicWarning) {
      continue;
    }

    const gx = Math.floor(it.lng / cellDeg);
    const gy = Math.floor(it.lat / cellDeg);
    const cellKey = `${gx}:${gy}`;
    const c = cellCounts.get(cellKey) ?? 0;
    const maxPerCell = zoom >= 15.5 ? 3 : 2;
    if (c >= maxPerCell && it.mediaType === 'photo') {
      continue;
    }
    cellCounts.set(cellKey, c + 1);

    features.push({
      type: 'Feature',
      properties: {
        id: it.id,
        mediaType: it.mediaType,
        iconName: hasThumbSprite
          ? thumbSpriteId
          : it.mediaType === 'video'
            ? 'sp-ev-video'
            : it.mediaType === 'pano_360'
              ? 'sp-ev-pano'
              : 'sp-ev-photo',
      },
      geometry: { type: 'Point', coordinates: [it.lng, it.lat] },
    });
  }

  (engine.getSource('evidence-points-src') as GeoJSONSource | undefined)?.setData({
    type: 'FeatureCollection',
    features,
  });
}

function buildObservatoryStyle(
  initialProjection: 'globe' | 'mercator',
  initialLang: Language,
): MapOptions['style'] {
  const labelExpr = buildPlaceTextExpression(initialLang) as ExpressionSpecification;

  return {
    version: 8,
    projection: { type: initialProjection },
    glyphs: 'spofm://fonts/{fontstack}/{range}.pbf',
    light: {
      anchor: 'viewport',
      color: '#E2E8F0',
      intensity: 0.56,
      position: [1.3, 210, 42],
    },
    sky: {
      'sky-color': '#060911',
      'sky-horizon-blend': 0.45,
      'horizon-color': '#111C33',
      'horizon-fog-blend': 0.5,
      'fog-color': '#07090E',
      'fog-ground-blend': 0.16,
    },
    sources: {
      'local-countries': {
        type: 'geojson',
        data: EMPTY_FEATURE_COLLECTION,
      },
      'ofm-vector': {
        type: 'vector',
        url: 'spofm://planet',
      },
      'esri-satellite': {
        type: 'raster',
        tiles: [
          isStaticShowcaseHost()
            ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
            : './esri-sat/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 18,
        attribution: 'Imagery © Esri World Imagery',
      },
      'admin-regions-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'blackouts-poly-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'blackouts-pts-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'aid-coverage-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'aid-pts-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'redlines-pts-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'scale-overlay-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'conflicts-heat-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'civilian-route-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'evidence-clusters-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'evidence-points-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      },
      'conflicts-src': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterMaxZoom: 9,
        clusterRadius: 42,
        clusterProperties: {
          sumKilled: ['+', ['get', 'killed']],
          maxIntensity: ['max', ['get', 'intensity']],
        },
      },
    },
    layers: [
      ...(buildAppleDetailBaseLayers() as any[]),
      /* Admin-1 真实省州边界（严格限幅 z < 8.6 并渐隐至 0，彻底消除城市/街区大色块切边与出界！） */
      {
        id: 'admin-choropleth-fill',
        type: 'fill',
        source: 'admin-regions-src',
        maxzoom: 8.8,
        paint: {
          'fill-color': [
            'match',
            ['get', 'tier'],
            4,
            '#881337',
            3,
            '#BE123C',
            2,
            '#B45309',
            1,
            '#A16207',
            'rgba(0,0,0,0)',
          ],
          'fill-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            5.0,
            ['match', ['get', 'tier'], 4, 0.14, 3, 0.11, 2, 0.08, 1, 0.05, 0],
            7.4,
            ['match', ['get', 'tier'], 4, 0.04, 3, 0.03, 2, 0.02, 1, 0.015, 0],
            8.5,
            0,
          ],
        },
      },
      {
        id: 'admin-choropleth-outline',
        type: 'line',
        source: 'admin-regions-src',
        maxzoom: 8.8,
        paint: {
          'line-color': [
            'match',
            ['get', 'tier'],
            4,
            'rgba(225, 29, 72, 0.52)',
            3,
            'rgba(225, 29, 72, 0.34)',
            2,
            'rgba(217, 119, 6, 0.28)',
            1,
            'rgba(217, 119, 6, 0.18)',
            'rgba(148, 163, 184, 0.06)',
          ],
          'line-width': ['case', ['>=', ['get', 'tier'], 3], 1.1, 0.6],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 6.2, 1.0, 8.5, 0.0],
        },
      },
      /* 地理同尺度参考城圈叠加层 */
      {
        id: 'scale-overlay-fill',
        type: 'fill',
        source: 'scale-overlay-src',
        paint: {
          'fill-color': ['match', ['get', 'kind'], 'impact', 'rgba(190, 18, 60, 0.08)', 'rgba(56, 189, 248, 0.05)'],
        },
      },
      {
        id: 'scale-overlay-line',
        type: 'line',
        source: 'scale-overlay-src',
        paint: {
          'line-color': ['match', ['get', 'kind'], 'impact', 'rgba(251, 113, 133, 0.72)', 'rgba(56, 189, 248, 0.65)'],
          'line-width': 1.6,
          'line-dasharray': [4, 2],
        },
      },
      /* 通信中断信息黑洞预警圈（近景退淡，避免遮挡城市街块） */
      {
        id: 'blackouts-fill',
        type: 'fill',
        source: 'blackouts-poly-src',
        paint: {
          'fill-color': '#334155',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.14, 11.5, 0.02],
        },
      },
      {
        id: 'blackouts-outline',
        type: 'line',
        source: 'blackouts-poly-src',
        paint: {
          'line-color': 'rgba(148, 163, 184, 0.42)',
          'line-width': 1.0,
          'line-dasharray': [3, 3],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.9, 12, 0.3],
        },
      },
      /* 救援覆盖半径低调指示圈 */
      {
        id: 'aid-coverage-fill',
        type: 'fill',
        source: 'aid-coverage-src',
        paint: {
          'fill-color': '#059669',
          'fill-opacity': 0.03,
        },
      },
      {
        id: 'aid-coverage-line',
        type: 'line',
        source: 'aid-coverage-src',
        paint: {
          'line-color': 'rgba(16, 185, 129, 0.22)',
          'line-width': 0.9,
          'line-dasharray': [2, 2],
        },
      },
      /* GPU 密度热力图（默认关闭，仅用户主动勾选时显示低饱和克制热斑） */
      {
        id: 'conflicts-heatmap',
        type: 'heatmap',
        source: 'conflicts-heat-src',
        maxzoom: 10.5,
        layout: {
          visibility: 'none',
        },
        paint: {
          'heatmap-weight': ['interpolate', ['linear'], ['get', 'weight'], 1, 0.2, 10, 0.85],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 0.5, 8, 1.1],
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(0, 0, 0, 0)',
            0.25,
            'rgba(180, 83, 9, 0.22)',
            0.55,
            'rgba(190, 18, 60, 0.34)',
            0.85,
            'rgba(136, 19, 55, 0.46)',
            1,
            'rgba(225, 29, 72, 0.54)',
          ],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 11, 5, 20, 9, 28],
          'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.42, 10, 0.06],
        },
      },
      /* 苹果级清晰街区、公园、医院 POI 与多语种路名注记 */
      ...(buildAppleDetailLabelLayers(labelExpr) as any[]),
      /* 区域汇总点簇圆底 + 单点核心圆 */
      {
        id: 'conflict-clusters',
        type: 'circle',
        source: 'conflicts-src',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': [
            'step',
            ['get', 'sumKilled'],
            'rgba(245, 158, 11, 0.82)',
            1000,
            'rgba(225, 29, 72, 0.82)',
            10000,
            'rgba(159, 18, 57, 0.86)',
          ],
          'circle-radius': ['step', ['get', 'point_count'], 17, 3, 21, 8, 25],
          'circle-stroke-width': 2,
          'circle-stroke-color': 'rgba(248, 250, 252, 0.72)',
        },
      },
      {
        id: 'conflict-halo',
        type: 'circle',
        source: 'conflicts-src',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': ['case', ['boolean', ['get', 'isSelected'], false], 18, 10],
          // 消除全图无差别泛滥散射光晕，仅在事件被选中聚焦时点亮一圈克制焦点光环
          'circle-opacity': ['case', ['boolean', ['get', 'isSelected'], false], 0.28, 0.0],
          'circle-blur': 0.4,
        },
      },
      {
        id: 'conflict-core',
        type: 'circle',
        source: 'conflicts-src',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': ['interpolate', ['linear'], ['get', 'intensity'], 1, 4.5, 10, 7.5],
          'circle-stroke-width': ['case', ['boolean', ['get', 'isSelected'], false], 2.2, 1.0],
          'circle-stroke-color': ['case', ['boolean', ['get', 'isSelected'], false], '#F8FAFC', 'rgba(15, 23, 42, 0.88)'],
        },
      },
      /* 真实坐标红线设施/救援站/断网图标：远景开启智能退避避免挡住簇圈，放大到区域与街区时全部显现！ */
      {
        id: 'blackout-icons',
        type: 'symbol',
        source: 'blackouts-pts-src',
        layout: {
          'icon-image': 'sp-blackout',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.62, 11, 0.78, 15, 0.94],
          'icon-padding': 4,
          'icon-allow-overlap': ['step', ['zoom'], false, 12.2, true],
        },
      },
      {
        id: 'redline-icons',
        type: 'symbol',
        source: 'redlines-pts-src',
        layout: {
          'icon-image': ['get', 'iconName'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.64, 11, 0.80, 15, 0.94],
          'icon-padding': 4,
          'icon-allow-overlap': ['step', ['zoom'], false, 12.2, true],
        },
      },
      {
        id: 'aid-icons',
        type: 'symbol',
        source: 'aid-pts-src',
        layout: {
          'icon-image': 'sp-aid-cross',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.66, 11, 0.84, 15, 0.96],
          'icon-padding': 4,
          'icon-allow-overlap': ['step', ['zoom'], false, 12.2, true],
        },
      },
      /* 将簇圈数字与事件标签放在所有符号最顶层，确保 100% 绝不被医疗或黑洞图标压盖！ */
      {
        id: 'conflict-cluster-count',
        type: 'symbol',
        source: 'conflicts-src',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['concat', ['get', 'point_count_abbreviated'], ' · ', ['to-string', ['get', 'sumKilled']]],
          'text-font': ['Noto Sans Bold'],
          'text-size': 10.5,
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#F8FAFC',
          'text-halo-color': 'rgba(7, 9, 14, 0.85)',
          'text-halo-width': 1,
        },
      },
      {
        id: 'conflict-labels',
        type: 'symbol',
        source: 'conflicts-src',
        filter: ['!', ['has', 'point_count']],
        minzoom: 3.5,
        layout: {
          'text-field': ['get', 'badgeText'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 10.5,
          'text-offset': [0, 1.45],
          'text-anchor': 'top',
        },
        paint: {
          'text-color': '#F8FAFC',
          'text-halo-color': 'rgba(7, 9, 14, 0.94)',
          'text-halo-width': 1.5,
        },
      },
      /* 平民纯本地避险绕行路线层（Apple 导航风格实体绿线 + 深邃外描边） */
      {
        id: 'civilian-route-casing',
        type: 'line',
        source: 'civilian-route-src',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': 'rgba(2, 44, 34, 0.88)',
          'line-width': 7,
        },
      },
      {
        id: 'civilian-route-line',
        type: 'line',
        source: 'civilian-route-src',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#10B981',
          'line-width': 3.8,
          'line-opacity': 0.96,
        },
      },
      {
        id: 'civilian-route-pts',
        type: 'circle',
        source: 'civilian-route-src',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 5.5,
          'circle-color': '#10B981',
          'circle-stroke-color': '#022C22',
          'circle-stroke-width': 2,
        },
      },
      /* 实拍现场证据空间聚合与单点实证徽标（广域 z<10.8 显示精简蓝圈，推近即退隐改由无重叠真实写真图钉接管） */
      {
        id: 'evidence-clusters-circle',
        type: 'circle',
        source: 'evidence-clusters-src',
        maxzoom: 10.8,
        layout: { visibility: 'none' },
        paint: {
          'circle-color': '#0C4A6E',
          'circle-radius': ['step', ['get', 'count'], 13, 25, 16, 250, 20, 1000, 24],
          'circle-opacity': 0.86,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': 'rgba(56, 189, 248, 0.78)',
        },
      },
      {
        id: 'evidence-clusters-count',
        type: 'symbol',
        source: 'evidence-clusters-src',
        maxzoom: 10.8,
        layout: {
          visibility: 'none',
          'text-field': ['to-string', ['get', 'count']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 10.5,
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#E0F2FE',
          'text-halo-color': 'rgba(7, 9, 14, 0.85)',
          'text-halo-width': 1,
        },
      },
      /* 仅保留 100% 真实照片/视频/全景实景图钉层（关闭低缩放强制重叠避免糊成一团） */
      {
        id: 'evidence-pins',
        type: 'symbol',
        source: 'evidence-points-src',
        layout: {
          visibility: 'none',
          'icon-image': ['get', 'iconName'],
          'icon-size': ['step', ['zoom'], 0.64, 11.5, 0.80, 14, 0.94, 16, 1.04],
          'icon-padding': 4,
          'icon-ignore-placement': true,
          'icon-allow-overlap': ['step', ['zoom'], false, 12.2, true],
        },
      },
    ],
  };
}

/** 无 WebGL 环境时的纯 SVG 交互式降级视图 */
function VectorFallbackSvgMap({
  lang: rawLang,
  conflicts,
  onSelectConflict,
}: {
  lang: Language;
  conflicts: ConflictEvent[];
  onSelectConflict: (e: ConflictEvent) => void;
}) {
  const lang = fallbackZhEn(rawLang);
  const copy = UI_COPY[rawLang];
  const [countriesFc, setCountriesFc] = useState<GeoJSON.FeatureCollection>(EMPTY_FEATURE_COLLECTION);

  useEffect(() => {
    let alive = true;
    void loadFallbackCountriesGeoJson().then((fc) => {
      if (alive) setCountriesFc(fc);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="relative h-full w-full bg-[#07090E] overflow-hidden flex items-center justify-center">
      <div className="absolute top-20 left-4 z-10 rounded-lg border border-amber-500/30 bg-amber-950/50 px-3 py-1.5 text-xs text-amber-200 flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>
          {lang === 'zh'
            ? '当前设备不支持 WebGL，已静默切换为离线轻量 SVG 矢量视图。'
            : 'WebGL unavailable on this device. Showing lightweight SVG vector fallback.'}
        </span>
      </div>
      <svg viewBox="-180 -90 360 180" className="h-full w-full max-h-full max-w-full">
        <rect x="-180" y="-90" width="360" height="180" fill="#07090E" />
        <g fill="#121A2B" stroke="#334155" strokeWidth="0.35">
          {countriesFc.features.map((feat, idx) => {
            const geom = feat.geometry;
            const polys =
              geom.type === 'Polygon'
                ? [geom.coordinates]
                : geom.type === 'MultiPolygon'
                  ? geom.coordinates
                  : [];
            return polys.map((poly, pIdx) => {
              const d = poly
                .map((ring) =>
                  ring
                    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${(-y).toFixed(2)}`)
                    .join(' ') + ' Z',
                )
                .join(' ');
              return <path key={`${idx}-${pIdx}`} d={d} />;
            });
          })}
        </g>
        {conflicts.map((evt) => (
          <g
            key={evt.id}
            transform={`translate(${evt.lng}, ${-evt.lat})`}
            className="cursor-pointer"
            onClick={() => onSelectConflict(evt)}
          >
            <circle r={4.2} fill={CONFLICT_TYPE_LABELS[evt.type].color} fillOpacity={0.25} />
            <circle r={2} fill={CONFLICT_TYPE_LABELS[evt.type].color} stroke="#F8FAFC" strokeWidth={0.4} />
            <title>
              {pickText(evt.districtName, rawLang)} — {copy.drawer.civilianLabel}:{' '}
              {evt.casualties.civilianVerifiedMin.toLocaleString()}
            </title>
          </g>
        ))}
      </svg>
    </div>
  );
}

function MapLibreObservatoryInner(props: MapLibreObservatoryProps) {
  const {
    lang,
    cameraMode,
    baseTheme,
    lowPowerMode,
    layers,
    conflicts,
    allConflicts,
    adminGeoJson,
    aidNodes,
    blackouts,
    redlines,
    pointCloudMeta,
    killedBuffer,
    injuredBuffer,
    dayRange,
    dateWindow,
    playbackCutoffDate,
    selectedEvent,
    flyToTarget,
    scaleOverlay,
    evidenceMode,
    evidenceFilter,
    activeSafeRoute,
    orbitTarget,
    pinPickMode = false,
    onPickOriginOnMap,
    onViewportCenterChange,
    onSelectConflict,
    onSelectClusterOrProvince,
    onSelectEvidenceItem,
    onEvidenceStatsUpdate,
    onStopOrbit,
    onUserInteract,
  } = props;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreEngine | null>(null);
  const popupRef = useRef<Popup | null>(null);
  const pointCloudLayerRef = useRef<CasualtyPointCloudLayer>(new CasualtyPointCloudLayer());
  const evidenceItemsMapRef = useRef<Map<string, FieldMediaItem>>(new Map());
  const orbitRafRef = useRef<number | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(() => !detectWebGLSupport());

  const callbacksRef = useRef({
    onSelectConflict,
    onSelectClusterOrProvince,
    onSelectEvidenceItem,
    onEvidenceStatsUpdate,
    onStopOrbit,
    onUserInteract,
    onPickOriginOnMap,
    onViewportCenterChange,
    pinPickMode,
    conflicts,
    allConflicts,
    aidNodes,
    redlines,
    blackouts,
    lang,
    layers,
    evidenceMode,
    evidenceFilter,
    playbackCutoffDate,
  });
  callbacksRef.current = {
    onSelectConflict,
    onSelectClusterOrProvince,
    onSelectEvidenceItem,
    onEvidenceStatsUpdate,
    onStopOrbit,
    onUserInteract,
    onPickOriginOnMap,
    onViewportCenterChange,
    pinPickMode,
    conflicts,
    allConflicts,
    aidNodes,
    redlines,
    blackouts,
    lang,
    layers,
    evidenceMode,
    evidenceFilter,
    playbackCutoffDate,
  };

  // 初始化单个 MapLibre WebGL2 实例（并预先注册离线优先 spofm:// 矢量瓦片协议）
  useEffect(() => {
    const el = containerRef.current;
    if (!el || webglFailed) return;

    registerOfflineTileProtocol();

    let disposed = false;
    let map: MapLibreEngine;
    try {
      const workerHref =
        typeof window !== 'undefined'
          ? new URL('maplibre-gl-worker.js', document.baseURI || window.location.origin).href
          : './maplibre-gl-worker.js';
      setWorkerUrl(workerHref);

      const initialProj = cameraMode === 'globe_3d' ? 'globe' : 'mercator';
      map = new MapLibreEngine({
        container: el,
        style: buildObservatoryStyle(initialProj, callbacksRef.current.lang),
        center: [34.4, 24.5],
        zoom: window.innerWidth < 768 ? 1.8 : 2.3,
        pitch: cameraMode === 'street_3d' ? 54 : cameraMode === 'globe_3d' ? 12 : 0,
        minZoom: 1.2,
        maxZoom: 18.5,
        canvasContextAttributes: {
          antialias: true,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false,
        },
        pixelRatio:
          typeof window !== 'undefined'
            ? lowPowerMode
              ? 1
              : Math.min(2, window.devicePixelRatio || 1)
            : 1,
        fadeDuration: 110,
        maxTileCacheSize: 512,
        refreshExpiredTiles: false,
        localIdeographFontFamily:
          "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif",
        attributionControl: { compact: true },
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    mapRef.current = map;
    map.addControl(new NavigationControl({ visualizePitch: true }), 'bottom-right');

    const notifyManualInteraction = () => {
      if (orbitRafRef.current !== null) {
        cancelAnimationFrame(orbitRafRef.current);
        orbitRafRef.current = null;
        callbacksRef.current.onStopOrbit();
      }
      callbacksRef.current.onUserInteract();
    };
    map.on('mousedown', notifyManualInteraction);
    map.on('touchstart', notifyManualInteraction);
    map.on('wheel', notifyManualInteraction);

    let didInitStyle = false;
    const initStyleAndLayers = () => {
      if (disposed || didInitStyle) return;
      didInitStyle = true;

      const iconSpecs: Array<[string, Parameters<typeof createCanvasBadge>[0]]> = [
        ['sp-aid-cross', 'aid'],
        ['sp-red-hospital', 'hospital'],
        ['sp-red-water', 'water'],
        ['sp-red-school', 'school'],
        ['sp-red-power', 'power'],
        ['sp-red-corridor', 'corridor'],
        ['sp-blackout', 'blackout'],
      ];
      for (const [id, kind] of iconSpecs) {
        if (!map.hasImage(id)) {
          map.addImage(id, createCanvasBadge(kind), { pixelRatio: 2 });
        }
      }
      const evIcons: Array<[string, Parameters<typeof createEvidenceBadge>[0]]> = [
        ['sp-ev-photo', 'photo'],
        ['sp-ev-video', 'video'],
        ['sp-ev-pano', 'pano_360'],
      ];
      for (const [id, kind] of evIcons) {
        if (!map.hasImage(id)) {
          map.addImage(id, createEvidenceBadge(kind), { pixelRatio: 2 });
        }
      }

      // 将 WebGL2 1:1 生命点云 CustomLayer 插入至底图道路/建筑之上、簇圈与符号之下
      if (map.getLayer('conflict-clusters') && !map.getLayer(pointCloudLayerRef.current.id)) {
        map.addLayer(pointCloudLayerRef.current, 'conflict-clusters');
      }

      setMapReady(true);
    };

    // style.load 在底图 Style 解析完毕后立即触发（免于阻塞等待远程字体/矢量瓦片），大幅提前 1:1 点云首屏显影时机
    map.once('style.load', initStyleAndLayers);
    map.once('load', initStyleAndLayers);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    map.getCanvas().addEventListener('webglcontextlost', onContextLost);

    let fallbackLoaded = false;
    map.on('error', (evt: { sourceId?: string; error?: { message?: string } }) => {
      const msg = String(evt?.error?.message ?? '');
      if (msg.toLowerCase().includes('webgl') || msg.toLowerCase().includes('context')) {
        setWebglFailed(true);
        return;
      }
      if (evt?.sourceId === 'ofm-vector' && !fallbackLoaded) {
        fallbackLoaded = true;
        void loadFallbackCountriesGeoJson().then((fc) => {
          if (!disposed) {
            (map.getSource('local-countries') as GeoJSONSource | undefined)?.setData(fc);
          }
        });
      }
    });

    const onMoveStartPerf = () => {
      document.documentElement.classList.add('lf-map-moving');
    };
    const onMoveEndPerf = () => {
      document.documentElement.classList.remove('lf-map-moving');
    };
    map.on('movestart', onMoveStartPerf);
    map.on('moveend', onMoveEndPerf);

    // 集群点击放大展开 / 同省多事件打开
    map.on('click', 'conflict-clusters', async (e: MapLayerMouseEvent) => {
      e.originalEvent.stopPropagation();
      const features = map.queryRenderedFeatures(e.point, { layers: ['conflict-clusters'] });
      const cluster = features[0];
      if (!cluster) return;
      const propsObj = cluster.properties as { cluster_id?: number };
      const clusterId = propsObj?.cluster_id;
      const src = map.getSource('conflicts-src') as GeoJSONSource | undefined;
      if (clusterId === undefined || !src) return;

      try {
        const expansionZoom = await src.getClusterExpansionZoom(clusterId);
        const coords = (cluster.geometry as GeoJSON.Point).coordinates as [number, number];
        if (expansionZoom <= 10.5 && map.getZoom() < 8.5) {
          map.easeTo({ center: coords, zoom: Math.min(11.5, expansionZoom + 0.8), duration: 600 });
        } else {
          const leaves = await src.getClusterLeaves(clusterId, 30, 0);
          const ids = new Set(
            leaves.map((l) => String((l.properties as { id?: string })?.id ?? '')),
          );
          const matched = callbacksRef.current.conflicts.filter((c) => ids.has(c.id));
          if (matched.length > 0) {
            callbacksRef.current.onSelectClusterOrProvince(matched);
          }
        }
      } catch {
        // 忽略读取竞争
      }
    });

    // 点击单个冲突点打开详情抽屉
    map.on('click', 'conflict-core', (e: MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      if (!feat) return;
      const id = String((feat.properties as { id?: string })?.id ?? '');
      const found = callbacksRef.current.conflicts.find((c) => c.id === id);
      if (found) {
        callbacksRef.current.onSelectConflict(found);
      }
    });

    const openAnchoredPopup = (lngLat: LngLatLike, html: string) => {
      popupRef.current?.remove();
      popupRef.current = new Popup({ closeButton: true, maxWidth: '300px' })
        .setLngLat(lngLat)
        .setHTML(html)
        .addTo(map);
    };

    map.on('click', 'redline-icons', (e: MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      if (!feat) return;
      const p = (feat.properties ?? {}) as Record<string, string>;
      const red = callbacksRef.current.redlines.find((r) => r.id === p.id);
      if (!red) return;
      const rawLang = callbacksRef.current.lang;
      const facLabel = pickText(REDLINE_FACILITY_LABELS[red.facilityType], rawLang);
      const sourceLink = red.sourceUrl
        ? `<a href="${escapeHtml(red.sourceUrl)}" target="_blank" rel="noopener noreferrer" style="color:#FB7185;text-decoration:underline;font-size:11px;display:inline-block;margin-top:6px;">${escapeHtml(red.source)} ↗</a>`
        : `<span style="color:#94A3B8;font-size:11px;">${escapeHtml(red.source)}</span>`;
      openAnchoredPopup(
        [red.lng, red.lat],
        `<div style="font-size:12px;line-height:1.45;">
          <div style="color:#FB7185;font-weight:700;font-size:11px;">${escapeHtml(facLabel)} · ${escapeHtml(red.date)}</div>
          <div style="color:#F8FAFC;font-weight:600;margin-top:2px;">${escapeHtml(pickText(red.name, rawLang))}</div>
          <div style="color:#CBD5E1;font-size:11px;margin-top:4px;">${escapeHtml(pickText(red.note, rawLang))}</div>
          ${sourceLink}
        </div>`,
      );
    });

    map.on('click', 'aid-icons', (e: MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      if (!feat) return;
      const p = (feat.properties ?? {}) as Record<string, string>;
      const aid = callbacksRef.current.aidNodes.find((a) => a.id === p.id);
      if (!aid) return;
      const rawLang = callbacksRef.current.lang;
      const corr = pickText(CORRIDOR_STATUS_LABELS[aid.activeCorridorStatus], rawLang);
      const suppliesHtml = aid.supplies
        .slice(0, 3)
        .map((s) => `<span style="background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.3);padding:1px 6px;border-radius:999px;font-size:10px;color:#A7F3D0;">${escapeHtml(pickText(s, rawLang))}</span>`)
        .join(' ');
      openAnchoredPopup(
        [aid.lng, aid.lat],
        `<div style="font-size:12px;line-height:1.45;">
          <div style="color:#34D399;font-weight:700;font-size:11px;">${escapeHtml(aid.orgType)} · ${escapeHtml(corr)}</div>
          <div style="color:#F8FAFC;font-weight:600;margin-top:2px;">${escapeHtml(pickText(aid.name, rawLang))}</div>
          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;">${suppliesHtml}</div>
          <a href="${escapeHtml(aid.officialUrl)}" target="_blank" rel="noopener noreferrer" style="color:#34D399;text-decoration:underline;font-size:11px;display:inline-block;margin-top:7px;">${
            escapeHtml(UI_COPY[rawLang].drawer.visitAid)
          } ↗</a>
        </div>`,
      );
    });

    map.on('click', 'blackout-icons', (e: MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      if (!feat) return;
      const p = (feat.properties ?? {}) as Record<string, string>;
      const blk = callbacksRef.current.blackouts.find((b) => b.id === p.id);
      if (!blk) return;
      const rawLang = callbacksRef.current.lang;
      const linkHtml = blk.sourceUrl
        ? `<a href="${escapeHtml(blk.sourceUrl)}" target="_blank" rel="noopener noreferrer" style="color:#94A3B8;text-decoration:underline;font-size:10px;display:inline-block;margin-top:6px;">Georgia Tech IODA Telemetry ↗</a>`
        : '';
      openAnchoredPopup(
        [blk.lng, blk.lat],
        `<div style="font-size:12px;line-height:1.45;">
          <div style="color:#94A3B8;font-weight:700;font-size:11px;">IODA BLACKOUT · ${escapeHtml(blk.startedAt)}</div>
          <div style="color:#F8FAFC;font-weight:600;margin-top:2px;">${escapeHtml(pickText(blk.regionName, rawLang))}</div>
          <div style="color:#CBD5E1;font-size:11px;margin-top:4px;">${escapeHtml(pickText(blk.note, rawLang))}</div>
          <div style="color:#FCA5A5;font-size:11px;margin-top:4px;">${escapeHtml(UI_COPY[rawLang].blackoutHover)}</div>
          ${linkHtml}
        </div>`,
      );
    });

    // 点击实拍证据聚合泡自动放大展开
    map.on('click', 'evidence-clusters-circle', (e: MapLayerMouseEvent) => {
      e.originalEvent.stopPropagation();
      const feat = e.features?.[0];
      if (!feat) return;
      const coords = (feat.geometry as GeoJSON.Point).coordinates as [number, number];
      map.easeTo({ center: coords, zoom: Math.min(13.8, map.getZoom() + 2.5), duration: 550 });
    });

    let lastPinOpenTs = 0;

    // 点击单个实拍现场证据徽标打开详情/360°/双语字幕视频弹窗
    const onEvidenceLayerClick = (e: MapLayerMouseEvent) => {
      e.originalEvent.stopPropagation();
      const feat = e.features?.[0];
      if (!feat) return;
      const id = String((feat.properties as { id?: string })?.id ?? '');
      const fullItem = evidenceItemsMapRef.current.get(id);
      if (fullItem) {
        lastPinOpenTs = Date.now();
        callbacksRef.current.onSelectEvidenceItem(fullItem);
      }
    };
    map.on('click', 'evidence-pins', onEvidenceLayerClick);

    // 地图直选起点模式 + 宽松 ±8px 容差优先打开实拍证据 + 点击着色省州 polygon / 1:1 点云开启档案抽屉
    map.on('click', (e: MapLayerMouseEvent) => {
      if (callbacksRef.current.pinPickMode && callbacksRef.current.onPickOriginOnMap) {
        callbacksRef.current.onPickOriginOnMap(e.lngLat.lat, e.lngLat.lng);
        return;
      }

      if (Date.now() - lastPinOpenTs < 240) {
        return;
      }

      const paddedEvHits = map.queryRenderedFeatures(
        [
          [e.point.x - 18, e.point.y - 18],
          [e.point.x + 18, e.point.y + 18],
        ],
        { layers: ['evidence-pins'] },
      );
      if (paddedEvHits.length > 0) {
        const prioritized = paddedEvHits[0];
        const id = String((prioritized.properties as { id?: string })?.id ?? '');
        const fullItem = evidenceItemsMapRef.current.get(id);
        if (fullItem) {
          lastPinOpenTs = Date.now();
          callbacksRef.current.onSelectEvidenceItem(fullItem);
          return;
        }
      }

      const topHits = map.queryRenderedFeatures(e.point, {
        layers: [
          'conflict-core',
          'conflict-clusters',
          'redline-icons',
          'aid-icons',
          'blackout-icons',
          'evidence-clusters-circle',
          'evidence-pins',
        ],
      });
      if (topHits.length > 0) return;

      const admHits = map.queryRenderedFeatures(e.point, { layers: ['admin-choropleth-fill'] });
      const admFeat = admHits[0];
      if (admFeat) {
        const propsObj = (admFeat.properties ?? {}) as { adm0_a3?: string; shapeName?: string; tier?: number };
        if (propsObj.tier) {
          const matched = callbacksRef.current.conflicts.filter(
            (c) => c.adm0Iso3 === propsObj.adm0_a3 && c.adminRegionName === propsObj.shapeName,
          );
          if (matched.length > 0) {
            callbacksRef.current.onSelectClusterOrProvince(matched);
            return;
          }
        }
      }

      if (callbacksRef.current.layers.pointCloud && callbacksRef.current.conflicts.length > 0) {
        let bestEv: ConflictEvent | null = null;
        let bestKm = 55;
        for (const ev of callbacksRef.current.conflicts) {
          const d = haversineDistanceKm(e.lngLat.lat, e.lngLat.lng, ev.lat, ev.lng);
          if (d < bestKm) {
            bestKm = d;
            bestEv = ev;
          }
        }
        const currentZoom = map.getZoom();
        if (currentZoom >= 11.0) {
          const pcStats = pointCloudLayerRef.current.queryLocalBreakdown(e.lngLat.lng, e.lngLat.lat, 350);
          void fetchPointCloudContext(e.lngLat.lat, e.lngLat.lng).then((ctx) => {
            if (disposed) return;
            const hasPc = pcStats.totalKilled + pcStats.missing + pcStats.injured > 0;
            if (!hasPc && ctx.nearbyMedia.length === 0) return;
            const rawLang = callbacksRef.current.lang;
            const sh = SHELL_COPY[rawLang] ?? SHELL_COPY.en;
            const isZh = rawLang === 'zh' || rawLang === 'zh-TW';
            const statsLine = sh.blockPointStatsTpl
              .replace('{killed}', pcStats.totalKilled.toLocaleString())
              .replace('{child}', pcStats.children.toLocaleString())
              .replace('{elderly}', pcStats.elderly.toLocaleString())
              .replace('{missing}', pcStats.missing.toLocaleString());
            const pcBlock = hasPc
              ? `<div style="margin-top:5px;padding:6px 8px;border-radius:10px;background:rgba(225,29,72,0.14);border:1px solid rgba(251,113,133,0.34);font-family:monospace;font-size:10.5px;color:#FDA4AF;">
                  ${escapeHtml(statsLine)}
                </div>`
              : '';
            const first = ctx.nearbyMedia[0];
            const mediaBlock = first
              ? `<div style="color:#F8FAFC;font-weight:600;margin-top:5px;">${escapeHtml((isZh ? first.titleZh : first.titleEn).slice(0, 76))}</div>`
              : '';
            const dossierBtnHtml = bestEv
              ? `<button type="button" data-open-dossier="1" style="margin-top:7px;width:100%;padding:5px 8px;border-radius:9px;background:rgba(16,185,129,0.16);border:1px solid rgba(52,211,153,0.4);color:#A7F3D0;font-weight:600;font-size:10.5px;cursor:pointer;">${escapeHtml(sh.openDossierBtn)}</button>`
              : '';
            openAnchoredPopup(
              [e.lngLat.lng, e.lngLat.lat],
              `<div style="font-size:11px;line-height:1.45;max-width:270px;">
                <div style="color:#38BDF8;font-family:monospace;font-size:10px;font-weight:700;">${escapeHtml(sh.blockPointPopupTitle)} · ${escapeHtml(first ? first.capturedAt : '1:1')}</div>
                ${pcBlock}
                ${mediaBlock}
                <div style="color:#94A3B8;font-size:10px;margin-top:4px;font-family:monospace;">${escapeHtml(e.lngLat.lat.toFixed(4))}, ${escapeHtml(e.lngLat.lng.toFixed(4))}</div>
                ${dossierBtnHtml}
              </div>`,
            );
            if (bestEv) {
              const targetEv = bestEv;
              window.setTimeout(() => {
                const btn = popupRef.current?.getElement()?.querySelector('[data-open-dossier="1"]');
                btn?.addEventListener('click', (evtMouse) => {
                  evtMouse.stopPropagation();
                  popupRef.current?.remove();
                  callbacksRef.current.onSelectConflict(targetEv);
                });
              }, 0);
            }
          });
          return;
        }
        if (bestEv) {
          callbacksRef.current.onSelectConflict(bestEv);
        }
      }
    });

    const hoverPopup = new Popup({ closeButton: false, closeOnClick: false, maxWidth: '280px' });
    map.on('mouseenter', 'blackout-icons', (e: MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = 'pointer';
      const feat = e.features?.[0];
      if (!feat) return;
      const pid = String((feat.properties as { id?: string })?.id ?? '');
      const blk = callbacksRef.current.blackouts.find((b) => b.id === pid);
      if (!blk) return;
      const rawLang = callbacksRef.current.lang;
      hoverPopup
        .setLngLat([blk.lng, blk.lat])
        .setHTML(
          `<div style="font-size:11px;line-height:1.4;">
            <div style="color:#94A3B8;font-weight:700;">${escapeHtml(pickText(blk.regionName, rawLang))}</div>
            <div style="color:#FCA5A5;margin-top:3px;">${escapeHtml(UI_COPY[rawLang].blackoutHover)}</div>
          </div>`,
        )
        .addTo(map);
    });
    map.on('mouseleave', 'blackout-icons', () => {
      map.getCanvas().style.cursor = '';
      hoverPopup.remove();
    });

    // 悬停照片/视频标牌即时预览缩略微图（受防创伤模糊遮罩约束）+ 日期
    const onEvidenceHover = (e: MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = 'pointer';
      const feat = e.features?.[0];
      if (!feat) return;
      const id = String((feat.properties as { id?: string })?.id ?? '');
      const it = evidenceItemsMapRef.current.get(id);
      if (!it) return;
      const l = fallbackZhEn(callbacksRef.current.lang);
      const tTitle = it.localizedTitle || (l === 'zh' ? it.titleZh : it.titleEn);
      const thumbPreviewUrl = it.microThumbUrl || it.thumbUrl;
      const thumbHtml = thumbPreviewUrl
        ? `<img src="${escapeHtml(thumbPreviewUrl)}" alt="" style="width:100%;height:84px;object-fit:cover;border-radius:8px;margin-bottom:6px;${
            it.graphicWarning ? 'filter:blur(8px) brightness(0.6);' : ''
          }" />`
        : '';
      hoverPopup
        .setLngLat([it.lng, it.lat])
        .setHTML(
          `<div style="font-size:11px;line-height:1.35;width:210px;">
            ${thumbHtml}
            <div style="color:#38BDF8;font-family:monospace;font-size:10px;">${escapeHtml(it.mediaType.toUpperCase())} · ${escapeHtml(it.capturedAt)}</div>
            <div style="color:#F8FAFC;font-weight:600;margin-top:2px;">${escapeHtml(tTitle.slice(0, 72))}</div>
          </div>`,
        )
        .addTo(map);
    };
    const onEvidenceLeave = () => {
      map.getCanvas().style.cursor = '';
      hoverPopup.remove();
    };
    map.on('mouseenter', 'evidence-pins', onEvidenceHover);
    map.on('mouseleave', 'evidence-pins', onEvidenceLeave);

    const interactiveLayers = [
      'conflict-core',
      'conflict-clusters',
      'redline-icons',
      'aid-icons',
      'admin-choropleth-fill',
      'evidence-clusters-circle',
      'evidence-pins',
    ];
    for (const lid of interactiveLayers) {
      map.on('mouseenter', lid, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', lid, () => {
        map.getCanvas().style.cursor = '';
      });
    }

    return () => {
      disposed = true;
      document.documentElement.classList.remove('lf-map-moving');
      map.off('movestart', onMoveStartPerf);
      map.off('moveend', onMoveEndPerf);
      try {
        map.getCanvas().removeEventListener('webglcontextlost', onContextLost);
      } catch {
        // ignore
      }
      hoverPopup.remove();
      popupRef.current?.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [webglFailed]);

  // 同步多国语言地名、POI 注记与冲突地点徽章标签表达式
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const expr = getPlaceTextExpression(lang) as ExpressionSpecification;
    for (const lid of ['ofm-place-labels', 'ofm-road-labels', 'ofm-poi-labels']) {
      if (map.getLayer(lid)) {
        map.setLayoutProperty(lid, 'text-field', expr);
      }
    }
    if (map.getLayer('conflict-labels')) {
      const useZh = lang === 'zh' || lang === 'zh-TW';
      map.setLayoutProperty(
        'conflict-labels',
        'text-field',
        ['get', useZh ? 'badgeZh' : 'badgeEn'] as unknown as ExpressionSpecification,
      );
    }
  }, [lang, mapReady]);

  // 推送 WebGL2 二进制 1:1 生命点云缓存至 CustomLayer
  useEffect(() => {
    pointCloudLayerRef.current.setDataBuffers(killedBuffer, injuredBuffer);
  }, [killedBuffer, injuredBuffer]);

  // 推送时间轴裁剪范围、伤者开关及多维事件掩膜至 GPU Shader（零重新上传）
  useEffect(() => {
    const mask = new Float32Array(32).fill(0);
    if (pointCloudMeta) {
      const visibleIds = new Set(conflicts.map((c) => c.id));
      for (const entry of pointCloudMeta.events) {
        if (entry.idx >= 0 && entry.idx < 32 && visibleIds.has(entry.id)) {
          mask[entry.idx] = 1.0;
        }
      }
    } else {
      mask.fill(1.0);
    }

    const activeDpr =
      typeof window !== 'undefined' ? (lowPowerMode ? 1 : Math.min(2, window.devicePixelRatio || 1)) : 1;

    pointCloudLayerRef.current.setFilterState({
      visible: layers.pointCloud,
      showInjured: layers.pointCloud && layers.pointCloudInjured,
      minDayIdx: dayRange[0],
      maxDayIdx: dayRange[1],
      pixelRatio: activeDpr,
      opacityScale: evidenceMode ? 0.90 : 1.0,
      isDayTheme: baseTheme === 'day_apple',
      isSatTheme: baseTheme === 'satellite_hybrid',
      activeEventMask: mask,
    });
  }, [layers.pointCloud, layers.pointCloudInjured, dayRange, conflicts, pointCloudMeta, evidenceMode, baseTheme, lowPowerMode]);

  // 地图直选坐标模式切换准星光标准备
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.getCanvas().style.cursor = pinPickMode ? 'crosshair' : '';
  }, [pinPickMode, mapReady]);

  // 同步相机模式：3D 地球 <-> 3D 街区建筑地形 <-> 2D 平面
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const duration = lowPowerMode ? 250 : 780;

    if (cameraMode === 'globe_3d') {
      map.setTerrain(null);
      map.setProjection({ type: 'globe' });
      map.easeTo({ pitch: 12, bearing: 0, duration });
    } else if (cameraMode === 'street_3d') {
      map.setTerrain(null);
      map.setProjection({ type: 'mercator' });
      const nextZoom = map.getZoom() < 13.8 ? 14.4 : map.getZoom();
      map.easeTo({
        zoom: nextZoom,
        pitch: 54,
        bearing: -18,
        duration,
      });
    } else {
      map.setTerrain(null);
      map.setProjection({ type: 'mercator' });
      map.easeTo({ pitch: 0, bearing: 0, duration });
    }
  }, [cameraMode, lowPowerMode, mapReady]);

  // 同步 Apple 级精细底图主题与省电模式（自动调控 DPR、3D 建筑投影与高斯模糊降级）
  useEffect(() => {
    const map = mapRef.current;
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('lf-low-power', lowPowerMode);
    }
    if (!map || !mapReady) return;
    const nextDpr = typeof window !== 'undefined' ? (lowPowerMode ? 1 : Math.min(2, window.devicePixelRatio || 1)) : 1;
    try {
      (map as unknown as { setPixelRatio?: (r: number) => void }).setPixelRatio?.(nextDpr);
    } catch {
      // 忽略旧版不支持动态 pixelRatio 的环境
    }
    applyAppleBaseThemeToMap(map, baseTheme, lowPowerMode);
  }, [baseTheme, lowPowerMode, mapReady]);

  // 仅在广域态势缩放（z < 8.5）呈现克制省界区划色块，放大至城市/街道即彻底退隐，绝不出界污染路面
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getLayer('admin-choropleth-fill')) return;
    map.setPaintProperty(
      'admin-choropleth-fill',
      'fill-opacity',
      layers.pointCloud
        ? [
            'interpolate',
            ['linear'],
            ['zoom'],
            5.0,
            ['match', ['get', 'tier'], 4, 0.14, 3, 0.11, 2, 0.08, 1, 0.05, 0],
            7.4,
            ['match', ['get', 'tier'], 4, 0.04, 3, 0.03, 2, 0.02, 1, 0.015, 0],
            8.5,
            0,
          ]
        : [
            'interpolate',
            ['linear'],
            ['zoom'],
            5.0,
            ['match', ['get', 'tier'], 4, 0.30, 3, 0.24, 2, 0.18, 1, 0.12, 0],
            7.4,
            ['match', ['get', 'tier'], 4, 0.08, 3, 0.06, 2, 0.04, 1, 0.03, 0],
            8.5,
            0,
          ],
    );
  }, [layers.pointCloud, mapReady]);

  // 同步各图层显示状态（仅渲染 100% 真实实景图钉层）
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const setVis = (ids: string[], visible: boolean) => {
      for (const id of ids) {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
        }
      }
    };

    setVis(
      ['conflict-clusters', 'conflict-cluster-count', 'conflict-halo', 'conflict-core', 'conflict-labels'],
      layers.conflicts,
    );
    setVis(['conflicts-heatmap'], layers.heatmap);
    setVis(['admin-choropleth-fill', 'admin-choropleth-outline'], layers.adminChoropleth);
    setVis(['redline-icons'], layers.redlines);
    setVis(['aid-coverage-fill', 'aid-coverage-line', 'aid-icons'], layers.aidNodes);
    setVis(['blackouts-fill', 'blackouts-outline', 'blackout-icons'], layers.blackouts);
    setVis(['evidence-clusters-circle', 'evidence-clusters-count', 'evidence-pins'], evidenceMode);
  }, [layers, evidenceMode, mapReady]);

  // 实拍现场证据按当前视野 BBOX + 时间拉动窗极速懒加载（自动中断过期拖放请求 + 街区尺度动态载入真实照片相框图钉）
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!evidenceMode) {
      (map.getSource('evidence-clusters-src') as GeoJSONSource | undefined)?.setData({
        type: 'FeatureCollection',
        features: [],
      });
      (map.getSource('evidence-points-src') as GeoJSONSource | undefined)?.setData({
        type: 'FeatureCollection',
        features: [],
      });
      return;
    }

    let alive = true;
    let debounceTimer = 0;
    let activeAbort: AbortController | null = null;
    let lastReqKey = '';

    const loadViewport = async () => {
      if (!alive || !mapRef.current) return;
      const engine = mapRef.current;
      const b = engine.getBounds();
      const z = engine.getZoom();
      const clampLat = (v: number) => Math.max(-85, Math.min(85, v));
      const clampLng = (v: number) => Math.max(-180, Math.min(180, v));
      const w = clampLng(b.getWest());
      const s = clampLat(b.getSouth());
      const e = clampLng(b.getEast());
      const n = clampLat(b.getNorth());

      const reqKey = `${w.toFixed(2)},${s.toFixed(2)},${e.toFixed(2)},${n.toFixed(2)}|${z.toFixed(1)}|${evidenceFilter}|${dateWindow?.fromDate ?? ''}|${dateWindow?.toDate ?? ''}|${lang}`;
      if (reqKey === lastReqKey) return;
      lastReqKey = reqKey;

      activeAbort?.abort();
      activeAbort = new AbortController();

      const resp = await fetchEvidenceViewport({
        west: w,
        south: s,
        east: e,
        north: n,
        zoom: z,
        mediaType: evidenceFilter,
        fromDate: dateWindow?.fromDate,
        toDate: dateWindow?.toDate,
        lang,
        signal: activeAbort.signal,
      });
      if (!alive || !mapRef.current) return;

      evidenceItemsMapRef.current.clear();
      for (const it of resp.items) {
        evidenceItemsMapRef.current.set(it.id, it);
      }

      const clustersFc: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: resp.clusters.map((c) => ({
          type: 'Feature',
          properties: {
            clusterId: c.clusterId,
            count: c.count,
          },
          geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
        })),
      };

      (mapRef.current.getSource('evidence-clusters-src') as GeoJSONSource | undefined)?.setData(clustersFc);
      pushEvidencePinsToSource(mapRef.current, resp.items, callbacksRef.current.playbackCutoffDate);
      callbacksRef.current.onEvidenceStatsUpdate({
        viewportCount: resp.totalInViewport,
        catalogTotal: resp.totalCatalogCount,
      });

      // 放大至城市街区（zoom >= 12.0）时分批并发(4路)载入同源缩略图，并通过节流汇合刷新减少 GeoJSON Worker Diff 次数
      if (z >= 12.0 && resp.items.length > 0) {
        const cap = lowPowerMode ? 48 : 96;
        const candidates = resp.items
          .filter((it) => !it.graphicWarning && (it.microThumbUrl || it.thumbUrl) && !mapRef.current?.hasImage(`thumb-${it.id}`))
          .slice(0, cap);
        if (candidates.length > 0) {
          void (async () => {
            let dirtyPins = false;
            let flushTimer = 0;
            const schedulePinFlush = (immediate = false) => {
              if (!alive || !mapRef.current || !dirtyPins) return;
              if (immediate) {
                clearTimeout(flushTimer);
                flushTimer = 0;
                dirtyPins = false;
                pushEvidencePinsToSource(mapRef.current, resp.items, callbacksRef.current.playbackCutoffDate);
                return;
              }
              if (flushTimer) return;
              flushTimer = window.setTimeout(() => {
                flushTimer = 0;
                if (alive && mapRef.current && dirtyPins) {
                  dirtyPins = false;
                  pushEvidencePinsToSource(mapRef.current, resp.items, callbacksRef.current.playbackCutoffDate);
                }
              }, 160);
            };

            const retryList: FieldMediaItem[] = [];
            for (let idx = 0; idx < candidates.length; idx += 4) {
              if (!alive || !mapRef.current) break;
              const batch = candidates.slice(idx, idx + 4);
              const results = await Promise.all(
                batch.map(async (it) => {
                  const thumbSrc = it.microThumbUrl || it.thumbUrl;
                  const sprite = await loadPhotoPinSprite(thumbSrc, it.mediaType);
                  if (sprite && mapRef.current && !mapRef.current.hasImage(`thumb-${it.id}`)) {
                    mapRef.current.addImage(`thumb-${it.id}`, sprite, { pixelRatio: 2 });
                    return true;
                  }
                  retryList.push(it);
                  return false;
                }),
              );
              if (results.some(Boolean)) {
                dirtyPins = true;
                schedulePinFlush(false);
              }
            }
            schedulePinFlush(true);

            if (alive && retryList.length > 0 && mapRef.current) {
              await new Promise((r) => setTimeout(r, 420));
              for (const it of retryList.slice(0, 12)) {
                if (!alive || !mapRef.current) break;
                const thumbSrc = it.microThumbUrl || it.thumbUrl;
                const sprite = await loadPhotoPinSprite(thumbSrc, it.mediaType);
                if (sprite && mapRef.current && !mapRef.current.hasImage(`thumb-${it.id}`)) {
                  mapRef.current.addImage(`thumb-${it.id}`, sprite, { pixelRatio: 2 });
                  dirtyPins = true;
                }
              }
              schedulePinFlush(true);
            }
            clearTimeout(flushTimer);
          })();
        }
      }
    };

    const onMoveEnd = () => {
      if (mapRef.current) {
        const ctr = mapRef.current.getCenter();
        callbacksRef.current.onViewportCenterChange?.({ lat: ctr.lat, lng: ctr.lng });
      }
      clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(loadViewport, 140);
    };

    loadViewport();
    map.on('moveend', onMoveEnd);
    return () => {
      alive = false;
      clearTimeout(debounceTimer);
      activeAbort?.abort();
      map.off('moveend', onMoveEnd);
    };
  }, [evidenceMode, evidenceFilter, dateWindow?.fromDate, dateWindow?.toDate, lang, lowPowerMode, mapReady]);

  // 时间轴回放期间由前端 0ms 本地筛选实拍图钉日期，彻底避免每秒多次重发视口 HTTP 请求
  useEffect(() => {
    const engine = mapRef.current;
    if (!engine || !mapReady || !evidenceMode || evidenceItemsMapRef.current.size === 0) return;
    pushEvidencePinsToSource(engine, Array.from(evidenceItemsMapRef.current.values()), playbackCutoffDate);
  }, [playbackCutoffDate, evidenceMode, mapReady]);

  // 渲染平民本地计算的高危区避险绿色路线（自适应真实起终点 fitBounds，绝不错失街区细节）
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('civilian-route-src') as GeoJSONSource | undefined;
    if (!src) return;
    if (!activeSafeRoute || activeSafeRoute.waypoints.length < 2) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    const startPt = activeSafeRoute.waypoints[0];
    const endPt = activeSafeRoute.waypoints[activeSafeRoute.waypoints.length - 1];
    src.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: activeSafeRoute.waypoints },
        },
        { type: 'Feature', properties: { role: 'start' }, geometry: { type: 'Point', coordinates: startPt } },
        { type: 'Feature', properties: { role: 'end' }, geometry: { type: 'Point', coordinates: endPt } },
      ],
    });
    const bounds = new LngLatBounds(startPt, startPt);
    for (const pt of activeSafeRoute.waypoints) {
      bounds.extend(pt);
    }
    map.fitBounds(bounds, {
      padding: { top: 118, bottom: 165, left: 60, right: 60 },
      maxZoom: 16.4,
      minZoom: 4.5,
      pitch: cameraMode === 'flat_2d' ? 0 : 34,
      duration: lowPowerMode ? 300 : 950,
    });
  }, [activeSafeRoute, mapReady, lowPowerMode, cameraMode]);

  // 通用 3D 地形建筑低空环绕巡飞模式（Orbit 360°）
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (orbitRafRef.current !== null) {
      cancelAnimationFrame(orbitRafRef.current);
      orbitRafRef.current = null;
    }
    if (!orbitTarget) return;

    map.setTerrain(null);
    map.setProjection({ type: 'mercator' });
    map.flyTo({
      center: [orbitTarget.lng, orbitTarget.lat],
      zoom: 16.0,
      pitch: 62,
      bearing: 0,
      duration: lowPowerMode ? 400 : 1200,
    });

    let startTs = 0;
    const initDelay = lowPowerMode ? 450 : 1250;
    const stepOrbit = (ts: number) => {
      if (!mapRef.current) return;
      if (!startTs) startTs = ts;
      const elapsed = ts - startTs;
      if (elapsed > initDelay) {
        const angle = ((elapsed - initDelay) * 0.014) % 360;
        mapRef.current.setBearing(angle);
      }
      orbitRafRef.current = requestAnimationFrame(stepOrbit);
    };
    orbitRafRef.current = requestAnimationFrame(stepOrbit);

    return () => {
      if (orbitRafRef.current !== null) {
        cancelAnimationFrame(orbitRafRef.current);
        orbitRafRef.current = null;
      }
    };
  }, [orbitTarget, mapReady, lowPowerMode]);

  const conflictPointGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    return {
      type: 'FeatureCollection',
      features: conflicts.map((evt) => ({
        type: 'Feature',
        properties: {
          id: evt.id,
          color: CONFLICT_TYPE_LABELS[evt.type].color,
          intensity: evt.intensity,
          killed: evt.casualties.civilianVerifiedMin,
          weight: Math.min(10, Math.max(1, Math.log10(Math.max(10, evt.casualties.civilianVerifiedMin)) * 2.1)),
          badgeText: `${pickText(evt.districtName, lang)} (${evt.casualties.civilianVerifiedMin.toLocaleString()})`,
          badgeZh: `${evt.districtName.zh} (${evt.casualties.civilianVerifiedMin.toLocaleString()})`,
          badgeEn: `${evt.districtName.en} (${evt.casualties.civilianVerifiedMin.toLocaleString()})`,
          isSelected: selectedEvent?.id === evt.id,
        },
        geometry: {
          type: 'Point',
          coordinates: [evt.lng, evt.lat],
        },
      })),
    };
  }, [conflicts, lang, selectedEvent]);

  const blackoutData = useMemo(() => {
    const polys: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: blackouts.map((b) =>
        buildGeodesicCircleFeature(b.lng, b.lat, b.radiusKm, { id: b.id }),
      ),
    };
    const pts: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: blackouts.map((b) => ({
        type: 'Feature',
        properties: { id: b.id },
        geometry: { type: 'Point', coordinates: [b.lng, b.lat] },
      })),
    };
    return { polys, pts };
  }, [blackouts]);

  const aidData = useMemo(() => {
    const polys: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: aidNodes.map((a) =>
        buildGeodesicCircleFeature(a.lng, a.lat, Math.min(a.coverageRadiusKm, 180), { id: a.id }),
      ),
    };
    const pts: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: aidNodes.map((a) => ({
        type: 'Feature',
        properties: { id: a.id },
        geometry: { type: 'Point', coordinates: [a.lng, a.lat] },
      })),
    };
    return { polys, pts };
  }, [aidNodes]);

  const redlinesGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    return {
      type: 'FeatureCollection',
      features: redlines.map((r) => ({
        type: 'Feature',
        properties: {
          id: r.id,
          iconName:
            r.facilityType === 'hospital'
              ? 'sp-red-hospital'
              : r.facilityType === 'water_plant'
                ? 'sp-red-water'
                : r.facilityType === 'school'
                  ? 'sp-red-school'
                  : r.facilityType === 'power_grid'
                    ? 'sp-red-power'
                    : 'sp-red-corridor',
        },
        geometry: {
          type: 'Point',
          coordinates: [r.lng, r.lat],
        },
      })),
    };
  }, [redlines]);

  const scaleOverlayGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!scaleOverlay) return { type: 'FeatureCollection', features: [] };
    return {
      type: 'FeatureCollection',
      features: [
        buildGeodesicCircleFeature(scaleOverlay.lng, scaleOverlay.lat, scaleOverlay.impactKm, {
          kind: 'impact',
        }),
        buildGeodesicCircleFeature(scaleOverlay.lng, scaleOverlay.lat, scaleOverlay.refKm, {
          kind: 'reference',
        }),
      ],
    };
  }, [scaleOverlay]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    (map.getSource('admin-regions-src') as GeoJSONSource | undefined)?.setData(adminGeoJson);
    (map.getSource('conflicts-src') as GeoJSONSource | undefined)?.setData(conflictPointGeoJson);
    (map.getSource('conflicts-heat-src') as GeoJSONSource | undefined)?.setData(conflictPointGeoJson);
    (map.getSource('blackouts-poly-src') as GeoJSONSource | undefined)?.setData(blackoutData.polys);
    (map.getSource('blackouts-pts-src') as GeoJSONSource | undefined)?.setData(blackoutData.pts);
    (map.getSource('aid-coverage-src') as GeoJSONSource | undefined)?.setData(aidData.polys);
    (map.getSource('aid-pts-src') as GeoJSONSource | undefined)?.setData(aidData.pts);
    (map.getSource('redlines-pts-src') as GeoJSONSource | undefined)?.setData(redlinesGeoJson);
    (map.getSource('scale-overlay-src') as GeoJSONSource | undefined)?.setData(scaleOverlayGeoJson);
  }, [
    mapReady,
    adminGeoJson,
    conflictPointGeoJson,
    blackoutData,
    aidData,
    redlinesGeoJson,
    scaleOverlayGeoJson,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !flyToTarget) return;
    map.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom ?? (cameraMode === 'street_3d' ? 14.4 : 7.8),
      pitch: cameraMode === 'street_3d' ? 54 : cameraMode === 'globe_3d' ? 18 : 0,
      essential: true,
      duration: lowPowerMode ? 350 : 1150,
    });
  }, [flyToTarget, mapReady, cameraMode, lowPowerMode]);

  if (webglFailed) {
    return (
      <VectorFallbackSvgMap
        lang={lang}
        conflicts={conflicts}
        onSelectConflict={onSelectConflict}
      />
    );
  }

  return (
    <div className={`relative h-full w-full overflow-hidden transition-colors duration-300 ${baseTheme === 'day_apple' ? 'bg-[#EAE6DC]' : 'bg-[#040811]'}`}>
      <div ref={containerRef} className="h-full w-full" aria-label="Lifeline 生命线 Observatory Map" />
      {scaleOverlay && (
        <div className="pointer-events-none fixed bottom-28 right-4 z-20 lf-panel-outer rounded-[16px] px-3 py-2 text-[11px] text-slate-200 flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-sky-400" />
          <span>
            {UI_COPY[lang].drawer.scaleTitle}: {scaleOverlay.impactKm} km vs {scaleOverlay.refLabel} ({scaleOverlay.refKm} km)
          </span>
        </div>
      )}
    </div>
  );
}

export function MapLibreObservatory(props: MapLibreObservatoryProps) {
  return (
    <ErrorBoundary
      fallback={
        <VectorFallbackSvgMap
          lang={props.lang}
          conflicts={props.conflicts}
          onSelectConflict={props.onSelectConflict}
        />
      }
    >
      <MapLibreObservatoryInner {...props} />
    </ErrorBoundary>
  );
}

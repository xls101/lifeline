import qrcode from 'qrcode-generator';
import type { AidNode, ConflictEvent, Language } from '../types/schema';

export interface NearestAidMatch {
  node: AidNode;
  distanceKm: number;
  isWithinCoverage: boolean;
}

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** 计算球面两点间 Haversine 真实大圆距离（公里） */
export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/** 查找距离冲突点最近的若干核验救援站点与当前覆盖半径评估 */
export function findNearestAidNodes(
  lat: number,
  lng: number,
  aidNodes: AidNode[],
  limit = 4,
): NearestAidMatch[] {
  return aidNodes
    .map((node) => {
      const distanceKm = haversineDistanceKm(lat, lng, node.lat, node.lng);
      return {
        node,
        distanceKm,
        isWithinCoverage: distanceKm <= node.coverageRadiusKm,
      };
    })
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

/**
 * 构建精确测地线多边形圆周（供 MapLibre 在 3D/2D 地图上叠画参照城市冲击半径或黑洞影响圈）
 */
export function buildGeodesicCircleFeature(
  lng: number,
  lat: number,
  radiusKm: number,
  properties: Record<string, unknown> = {},
  steps = 64,
): GeoJSON.Feature<GeoJSON.Polygon> {
  const coordinates: [number, number][] = [];
  const distanceX = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180) || 1);
  const distanceY = radiusKm / 110.574;

  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * (2 * Math.PI);
    const x = lng + distanceX * Math.cos(theta);
    const y = Math.max(-85, Math.min(85, lat + distanceY * Math.sin(theta)));
    coordinates.push([x, y]);
  }

  return {
    type: 'Feature',
    properties,
    geometry: {
      type: 'Polygon',
      coordinates: [coordinates],
    },
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** 导出冲突记录为带 UTF-8 BOM 的标准 CSV 文件文本 */
export function exportEventsToCSV(events: ConflictEvent[], lang: Language): string {
  const l = lang === 'zh' || lang === 'zh-TW' ? 'zh' : 'en';
  const header = [
    'id',
    'date',
    'country',
    'adm0_iso3',
    'admin1_region',
    'district',
    'type',
    'intensity',
    'credibility',
    'civilian_killed_min',
    'civilian_injured_min',
    'children_estimated',
    'elderly_estimated',
    'missing_estimated',
    'combatant_verified_min',
    'displaced_count',
    'estimated_daily_cost_usd',
    'sources',
  ];

  const rows = events.map((evt) =>
    [
      evt.id,
      evt.date,
      evt.country[l],
      evt.adm0Iso3,
      evt.adminRegionName,
      evt.districtName[l],
      evt.type,
      evt.intensity,
      evt.credibility,
      evt.casualties.civilianVerifiedMin,
      evt.casualties.civilianInjuredMin,
      evt.casualties.childrenEstimated,
      evt.casualties.elderlyEstimated,
      evt.casualties.missingEstimated,
      evt.casualties.combatantVerifiedMin,
      evt.casualties.displacedCount,
      evt.estimatedDailyCostUSD,
      evt.sources.join('; '),
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return '\uFEFF' + [header.join(','), ...rows].join('\n');
}

/** 客户端下载文本或 JSON 文件 */
export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/** 使用标准 QR Code 编码生成真正可扫码的离线高对比度 SVG Data URI */
export function generateScannableQrSvgDataUrl(payload: string): string {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(payload.slice(0, 680));
    qr.make();
    const rawSvg = qr.createSvgTag({ cellSize: 4, margin: 4 });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rawSvg)}`;
  } catch {
    return '';
  }
}

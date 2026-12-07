import type {
  AdminSeverityStat,
  AidNode,
  BlackoutZone,
  ConflictEvent,
  DailyTrendPoint,
  DatasetMeta,
  HumanitarianRedline,
  Language,
  LiveTelemetrySnapshot,
  LocalizedText,
  MediaEvidenceKind,
  MediaViewportResponse,
  MultiFilterState,
  PointCloudMeta,
  TimeWindow,
} from '../types/schema';
import { isStaticShowcaseHost } from './offlineTiles';
import {
  fetchBinaryWithOfflineFallback,
  fetchWithOfflineFallback,
  setActiveDatasetVersion,
} from './offlineCache';

export interface ObservatoryDataset {
  meta: DatasetMeta;
  conflicts: ConflictEvent[];
  aidNodes: AidNode[];
  blackouts: BlackoutZone[];
  redlines: HumanitarianRedline[];
  dailyTrends: DailyTrendPoint[];
  adminRegions: GeoJSON.FeatureCollection;
  pointCloudMeta: PointCloudMeta | null;
  liveTelemetry: LiveTelemetrySnapshot;
  fromCache: boolean;
}

export interface SearchHit {
  kind: 'conflict' | 'admin' | 'aid' | 'redline' | 'blackout';
  id: string;
  title: LocalizedText;
  subtitle: LocalizedText;
  lat: number;
  lng: number;
  conflict?: ConflictEvent;
  tier?: number;
}

export interface RedlineFacilitySummary {
  hospital: number;
  school: number;
  water_plant: number;
  power_grid: number;
  corridor: number;
}

const metaJsonInFlight = new Map<string, Promise<{ data: DatasetMeta; fromCache: boolean }>>();

/** 共享拉取 3KB meta.json，避免并发请求重复校验并向其余大文件提供版本戳 */
export async function fetchObservatoryMeta(): Promise<{ data: DatasetMeta; fromCache: boolean }> {
  const key = 'meta';
  let p = metaJsonInFlight.get(key);
  if (!p) {
    p = fetchWithOfflineFallback<DatasetMeta>('./data/meta.json', 'meta').then((res) => {
      if (!res.fromCache && res.data.lastSyncedAt) {
        setActiveDatasetVersion(res.data.lastSyncedAt);
      }
      return res;
    });
    metaJsonInFlight.set(key, p);
    try {
      return await p;
    } finally {
      setTimeout(() => metaJsonInFlight.delete(key), 2500);
    }
  }
  return p;
}

/** 并发拉取全量观测站主数据包（优先拉取 3KB meta.json 校验版本戳，未变更字段秒读 IndexedDB） */
export async function loadObservatoryDataset(): Promise<ObservatoryDataset> {
  const metaRes = await fetchObservatoryMeta();
  const versionTag = !metaRes.fromCache ? metaRes.data.lastSyncedAt : undefined;
  if (versionTag) setActiveDatasetVersion(versionTag);
  const fetchOpts = versionTag ? { versionTag } : undefined;

  const [
    conflictsRes,
    aidRes,
    blackoutRes,
    redlineRes,
    trendsRes,
    adminRes,
    pcMetaRes,
    liveRes,
  ] = await Promise.all([
    fetchWithOfflineFallback<ConflictEvent[]>('./data/conflicts.json', 'conflicts', fetchOpts),
    fetchWithOfflineFallback<AidNode[]>('./data/aid_nodes.json', 'aid_nodes', fetchOpts),
    fetchWithOfflineFallback<BlackoutZone[]>('./data/blackouts.json', 'blackouts', fetchOpts),
    fetchWithOfflineFallback<HumanitarianRedline[]>('./data/redlines.json', 'redlines', fetchOpts),
    fetchWithOfflineFallback<DailyTrendPoint[]>('./data/daily_trends.json', 'daily_trends', fetchOpts),
    fetchWithOfflineFallback<GeoJSON.FeatureCollection>('./data/admin_regions.json', 'admin_regions', fetchOpts),
    fetchWithOfflineFallback<PointCloudMeta>('./data/pointcloud_meta.json', 'pointcloud_meta', fetchOpts).catch(() => ({
      data: null,
      fromCache: false,
    })),
    fetchWithOfflineFallback<LiveTelemetrySnapshot>('./data/live_telemetry.json', 'live_telemetry', fetchOpts).catch(() => ({
      data: { updatedAt: '', iodaAlerts: [], hdxDatasets: [] } as LiveTelemetrySnapshot,
      fromCache: false,
    })),
  ]);

  const sortedConflicts = [...conflictsRes.data].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );

  return {
    meta: metaRes.data,
    conflicts: sortedConflicts,
    aidNodes: aidRes.data,
    blackouts: blackoutRes.data,
    redlines: redlineRes.data,
    dailyTrends: trendsRes.data,
    adminRegions: adminRes.data,
    pointCloudMeta: pcMetaRes.data,
    liveTelemetry: liveRes.data,
    fromCache:
      metaRes.fromCache ||
      conflictsRes.fromCache ||
      aidRes.fromCache ||
      blackoutRes.fromCache ||
      redlineRes.fromCache ||
      trendsRes.fromCache ||
      adminRes.fromCache,
  };
}

/** 加载 1:1 遇难/失联平民二进制点云流（12 字节/点，自动等待 meta 版本戳以秒命中 IndexedDB） */
export async function loadKilledPointCloudBinary(versionTag?: string): Promise<ArrayBuffer> {
  let ver = versionTag;
  if (!ver) {
    try {
      const m = await fetchObservatoryMeta();
      if (!m.fromCache && m.data.lastSyncedAt) ver = m.data.lastSyncedAt;
    } catch {
      // 离线直接尝试读取 IndexedDB 缓存
    }
  }
  const res = await fetchBinaryWithOfflineFallback(
    './data/casualty_killed.bin',
    'casualty_killed_bin',
    ver ? { versionTag: ver } : undefined,
  );
  return res.buffer;
}

/** 按需加载 1:1 平民受伤二进制点云流（12 字节/点） */
export async function loadInjuredPointCloudBinary(versionTag?: string): Promise<ArrayBuffer> {
  let ver = versionTag;
  if (!ver) {
    try {
      const m = await fetchObservatoryMeta();
      if (!m.fromCache && m.data.lastSyncedAt) ver = m.data.lastSyncedAt;
    } catch {
      // ignore
    }
  }
  const res = await fetchBinaryWithOfflineFallback(
    './data/casualty_injured.bin',
    'casualty_injured_bin',
    ver ? { versionTag: ver } : undefined,
  );
  return res.buffer;
}

/**
 * Silent Crisis（被遗忘危机）量化指数：
 * 受波及平民苦难规模大，但国际主流报道度低时得分高。
 */
export function computeSilentCrisisScore(event: ConflictEvent): number {
  const severity =
    event.casualties.civilianVerifiedMin * 2 + event.casualties.displacedCount / 50000;
  return severity / Math.max(1, event.mediaAttentionScore);
}

export function isSilentCrisisEvent(event: ConflictEvent): boolean {
  return event.mediaAttentionScore <= 3.5 || computeSilentCrisisScore(event) >= 120;
}

/** 获取数据集基准锚定日期 */
export function getDatasetAnchorDate(events: ConflictEvent[], trends: DailyTrendPoint[]): Date {
  const latestTrend = trends.length > 0 ? trends[trends.length - 1].date : undefined;
  const latestEvent = events.length > 0 ? events[0].date : undefined;
  const anchorStr = latestTrend && (!latestEvent || latestTrend >= latestEvent) ? latestTrend : latestEvent;
  return anchorStr ? new Date(`${anchorStr}T00:00:00Z`) : new Date();
}

/** 解析时间窗口对应的 0..364 起止日期索引（驱动 WebGL2 点云随时间滑杆生长裁剪） */
export function resolveDayIndexBounds(
  timeWindow: TimeWindow,
  customDateRange: [string, string],
  trends: DailyTrendPoint[],
  playbackDayCursor: number | null,
): { minDayIdx: number; maxDayIdx: number; windowDays: number } {
  const total = Math.max(1, trends.length);
  const startDateMs = trends.length > 0 ? new Date(`${trends[0].date}T00:00:00Z`).getTime() : 0;
  const dayMs = 24 * 60 * 60 * 1000;

  if (playbackDayCursor !== null) {
    const clampedMax = Math.max(0, Math.min(total - 1, playbackDayCursor));
    return {
      minDayIdx: 0,
      maxDayIdx: clampedMax,
      windowDays: clampedMax + 1,
    };
  }

  if (timeWindow === '7d') {
    return { minDayIdx: Math.max(0, total - 7), maxDayIdx: total - 1, windowDays: 7 };
  }
  if (timeWindow === '30d') {
    return { minDayIdx: Math.max(0, total - 30), maxDayIdx: total - 1, windowDays: 30 };
  }
  if (timeWindow === '1y' || timeWindow === 'all') {
    return { minDayIdx: 0, maxDayIdx: total - 1, windowDays: total };
  }

  const sMs = new Date(`${customDateRange[0]}T00:00:00Z`).getTime();
  const eMs = new Date(`${customDateRange[1]}T00:00:00Z`).getTime();
  const minIdx = Math.max(0, Math.min(total - 1, Math.round((sMs - startDateMs) / dayMs)));
  const maxIdx = Math.max(minIdx, Math.min(total - 1, Math.round((eMs - startDateMs) / dayMs)));
  return { minDayIdx: minIdx, maxDayIdx: maxIdx, windowDays: maxIdx - minIdx + 1 };
}

/** 根据时间窗口、自定义起止日期、回放游标、多维筛选项与 Silent Crisis 模式精确过滤事件 */
export function filterConflicts(params: {
  events: ConflictEvent[];
  trends: DailyTrendPoint[];
  timeWindow: TimeWindow;
  customDateRange?: [string, string] | null;
  playbackDayCursor?: number | null;
  filterState?: MultiFilterState;
  silentCrisisOnly: boolean;
}): ConflictEvent[] {
  const {
    events,
    trends,
    timeWindow,
    customDateRange,
    playbackDayCursor,
    filterState,
    silentCrisisOnly,
  } = params;
  const playbackEndStr =
    playbackDayCursor !== null && playbackDayCursor !== undefined && trends[playbackDayCursor]
      ? trends[playbackDayCursor].date
      : null;

  return events.filter((evt) => {
    const evtDate = evt.date;
    if (playbackEndStr) {
      // 持续活跃的战区点云自初期生长累加，仅保留日期早于游标或高持续度基线危机
      if (evtDate > playbackEndStr && playbackDayCursor !== null && playbackDayCursor !== undefined && playbackDayCursor < 30 && evt.intensity < 8) {
        return false;
      }
    } else if (timeWindow === 'custom' && customDateRange) {
      const [startStr, endStr] = customDateRange;
      if (startStr > trends[0]?.date && endStr < trends[trends.length - 1]?.date) {
        if (evtDate < startStr && evt.intensity < 8) return false;
      }
    }

    if (silentCrisisOnly && !isSilentCrisisEvent(evt)) {
      return false;
    }

    if (filterState) {
      if (filterState.conflictTypes.length > 0 && !filterState.conflictTypes.includes(evt.type)) {
        return false;
      }
      if (
        filterState.credibilities.length > 0 &&
        !filterState.credibilities.includes(evt.credibility)
      ) {
        return false;
      }
      if (filterState.theaterKey !== 'ALL' && evt.theaterKey !== filterState.theaterKey) {
        return false;
      }
      if (evt.casualties.civilianVerifiedMin < filterState.minCivilianToll) {
        return false;
      }
    }

    return true;
  });
}

function computeGeometryCentroid(geom: GeoJSON.Geometry): [number, number] | null {
  let coords: number[][] = [];
  if (geom.type === 'Polygon' && geom.coordinates.length > 0) {
    coords = geom.coordinates[0];
  } else if (geom.type === 'MultiPolygon' && geom.coordinates.length > 0 && geom.coordinates[0].length > 0) {
    coords = geom.coordinates[0][0];
  }
  if (coords.length === 0) return null;
  let lngSum = 0;
  let latSum = 0;
  for (const pt of coords) {
    lngSum += pt[0];
    latSum += pt[1];
  }
  return [lngSum / coords.length, latSum / coords.length];
}

/** 依据真实 Admin-1 省/州多边形边界聚合伤亡并计算 4 级疫情色阶 */
export function computeAdminSeverityData(
  filteredEvents: ConflictEvent[],
  adminRegions: GeoJSON.FeatureCollection,
): {
  rankedStats: AdminSeverityStat[];
  enrichedGeoJson: GeoJSON.FeatureCollection;
} {
  const buckets = new Map<
    string,
    {
      countryName: LocalizedText;
      killed: number;
      injured: number;
      missing: number;
      displaced: number;
      weightedScore: number;
      latSum: number;
      lngSum: number;
      count: number;
      primaryEventId: string;
    }
  >();

  for (const evt of filteredEvents) {
    const key = `${evt.adm0Iso3}::${evt.adminRegionName}`;
    const existing = buckets.get(key);
    const weight =
      evt.casualties.civilianVerifiedMin * 1.4 +
      evt.casualties.civilianInjuredMin * 0.4 +
      evt.casualties.displacedCount / 400;

    if (existing) {
      existing.killed += evt.casualties.civilianVerifiedMin;
      existing.injured += evt.casualties.civilianInjuredMin;
      existing.missing += evt.casualties.missingEstimated;
      existing.displaced += evt.casualties.displacedCount;
      existing.weightedScore += weight;
      existing.latSum += evt.lat;
      existing.lngSum += evt.lng;
      existing.count += 1;
    } else {
      buckets.set(key, {
        countryName: evt.country,
        killed: evt.casualties.civilianVerifiedMin,
        injured: evt.casualties.civilianInjuredMin,
        missing: evt.casualties.missingEstimated,
        displaced: evt.casualties.displacedCount,
        weightedScore: weight,
        latSum: evt.lat,
        lngSum: evt.lng,
        count: 1,
        primaryEventId: evt.id,
      });
    }
  }

  const rankedStats: AdminSeverityStat[] = [];

  const enrichedFeatures = adminRegions.features.map((feat) => {
    const props = (feat.properties ?? {}) as {
      adm0_a3?: string;
      shapeName?: string;
      shapeID?: string;
    };
    const adm0 = props.adm0_a3 ?? '';
    const shapeName = props.shapeName ?? '';
    const key = `${adm0}::${shapeName}`;
    const agg = buckets.get(key);

    let tier: 0 | 1 | 2 | 3 | 4 = 0;
    if (agg) {
      if (agg.killed >= 5000 || agg.displaced >= 2000000) {
        tier = 4;
      } else if (agg.killed >= 1000 || agg.displaced >= 500000) {
        tier = 3;
      } else if (agg.killed >= 250 || agg.displaced >= 100000) {
        tier = 2;
      } else {
        tier = 1;
      }

      const centroid = computeGeometryCentroid(feat.geometry);
      rankedStats.push({
        featureKey: key,
        adm0Iso3: adm0,
        shapeName,
        countryName: agg.countryName,
        tier,
        score: Math.round(agg.weightedScore),
        killed: agg.killed,
        injured: agg.injured,
        missing: agg.missing,
        displaced: agg.displaced,
        lat: agg.count > 0 ? agg.latSum / agg.count : (centroid?.[1] ?? 0),
        lng: agg.count > 0 ? agg.lngSum / agg.count : (centroid?.[0] ?? 0),
      });
    }

    return {
      ...feat,
      properties: {
        ...props,
        featureKey: key,
        tier,
        killed: agg?.killed ?? 0,
        injured: agg?.injured ?? 0,
        missing: agg?.missing ?? 0,
        displaced: agg?.displaced ?? 0,
        eventCount: agg?.count ?? 0,
        primaryEventId: agg?.primaryEventId ?? '',
      },
    };
  });

  rankedStats.sort((a, b) => b.score - a.score);

  return {
    rankedStats,
    enrichedGeoJson: {
      type: 'FeatureCollection',
      features: enrichedFeatures,
    },
  };
}

export interface TheaterCostBreakdown {
  theaterKey: string;
  dailyCostUsd: number;
  sharePercent: number;
  killedMin: number;
  displaced: number;
}

/** 汇总当前过滤数据集中的全球指标、分战区耗费及人道红线损毁构成 */
export function summarizeWindowMetrics(
  events: ConflictEvent[],
  redlines: HumanitarianRedline[] = [],
) {
  let civilianMin = 0;
  let civilianInjuredMin = 0;
  let childrenEst = 0;
  let elderlyEst = 0;
  let missingEst = 0;
  let displaced = 0;
  let dailyCostUsd = 0;
  const theaterMap = new Map<string, { cost: number; killed: number; displaced: number }>();

  for (const evt of events) {
    civilianMin += evt.casualties.civilianVerifiedMin;
    civilianInjuredMin += evt.casualties.civilianInjuredMin;
    childrenEst += evt.casualties.childrenEstimated;
    elderlyEst += evt.casualties.elderlyEstimated;
    missingEst += evt.casualties.missingEstimated;
    displaced += evt.casualties.displacedCount;
    dailyCostUsd += evt.estimatedDailyCostUSD;

    const prev = theaterMap.get(evt.theaterKey);
    if (prev) {
      prev.cost += evt.estimatedDailyCostUSD;
      prev.killed += evt.casualties.civilianVerifiedMin;
      prev.displaced += evt.casualties.displacedCount;
    } else {
      theaterMap.set(evt.theaterKey, {
        cost: evt.estimatedDailyCostUSD,
        killed: evt.casualties.civilianVerifiedMin,
        displaced: evt.casualties.displacedCount,
      });
    }
  }

  const redlineBreakdown: RedlineFacilitySummary = {
    hospital: 0,
    school: 0,
    water_plant: 0,
    power_grid: 0,
    corridor: 0,
  };
  for (const r of redlines) {
    redlineBreakdown[r.facilityType] += 1;
  }

  const byTheater: TheaterCostBreakdown[] = Array.from(theaterMap.entries())
    .map(([theaterKey, val]) => ({
      theaterKey,
      dailyCostUsd: val.cost,
      sharePercent: dailyCostUsd > 0 ? Math.round((val.cost / dailyCostUsd) * 100) : 0,
      killedMin: val.killed,
      displaced: val.displaced,
    }))
    .sort((a, b) => b.dailyCostUsd - a.dailyCostUsd);

  return {
    civilianMin,
    civilianInjuredMin,
    childrenEst,
    elderlyEst,
    missingEst,
    displaced,
    dailyCostUsd,
    byTheater,
    redlineBreakdown,
  };
}

/** 根据时间轴滑动游标或收窄天窗，动态联动估算窗口期伤亡与经济代价（解决顶部指标不随滑块更新的问题） */
export function computeTimelineLinkedMetrics(
  base: ReturnType<typeof summarizeWindowMetrics>,
  trends: DailyTrendPoint[],
  dayBounds: { minDayIdx: number; maxDayIdx: number; windowDays: number },
  playbackDayCursor: number | null,
  hasTheaterFilter: boolean,
) {
  if (trends.length === 0) return base;
  const latestPt = trends[trends.length - 1];
  const latestTotal = Math.max(1, latestPt.killedCumulative);

  if (playbackDayCursor !== null) {
    const pt = trends[Math.max(0, Math.min(trends.length - 1, playbackDayCursor))];
    const ratio = Math.max(0, Math.min(1, pt.killedCumulative / latestTotal));
    return {
      ...base,
      civilianMin: hasTheaterFilter ? Math.round(base.civilianMin * ratio) : pt.killedCumulative,
      displaced: hasTheaterFilter ? Math.round(base.displaced * (0.35 + 0.65 * ratio)) : pt.displacedCumulative,
      effectiveDays: dayBounds.windowDays,
    };
  }

  // 当选择近 7 天或近 30 天（无回放指针）时，按区间增量精确核算窗口期伤亡，避免与“全跨度 13.7万”混淆
  if (dayBounds.windowDays < trends.length - 2) {
    const startPt = dayBounds.minDayIdx > 0 ? trends[dayBounds.minDayIdx - 1] : null;
    const endPt = trends[Math.max(0, Math.min(trends.length - 1, dayBounds.maxDayIdx))];
    const deltaKilled = Math.max(
      1,
      endPt.killedCumulative - (startPt ? startPt.killedCumulative : 0),
    );
    const ratio = Math.max(0.01, Math.min(1, deltaKilled / latestTotal));
    return {
      ...base,
      civilianMin: hasTheaterFilter ? Math.max(1, Math.round(base.civilianMin * ratio)) : deltaKilled,
      displaced: hasTheaterFilter ? base.displaced : endPt.displacedCumulative,
      effectiveDays: dayBounds.windowDays,
    };
  }

  return {
    ...base,
    effectiveDays: dayBounds.windowDays,
  };
}

/** 全站综合实时模糊检索：覆盖冲突地区、Admin-1 省州、医院/水源设施、救援站与通信黑洞 */
export function searchObservatoryEntities(params: {
  query: string;
  conflicts: ConflictEvent[];
  adminStats: AdminSeverityStat[];
  aidNodes: AidNode[];
  redlines: HumanitarianRedline[];
  blackouts: BlackoutZone[];
  lang: Language;
}): SearchHit[] {
  const q = params.query.trim().toLowerCase();
  if (!q) return [];

  const hits: SearchHit[] = [];

  for (const evt of params.conflicts) {
    const hay = `${evt.regionName.zh} ${evt.regionName.en} ${evt.country.zh} ${evt.country.en} ${evt.districtName.zh} ${evt.districtName.en} ${evt.adminRegionName}`.toLowerCase();
    if (hay.includes(q)) {
      hits.push({
        kind: 'conflict',
        id: evt.id,
        title: evt.districtName,
        subtitle: {
          zh: `${evt.country.zh} · ${evt.adminRegionName} · 核验遇难 ${evt.casualties.civilianVerifiedMin.toLocaleString()}`,
          en: `${evt.country.en} · ${evt.adminRegionName} · Verified Toll ${evt.casualties.civilianVerifiedMin.toLocaleString()}`,
        },
        lat: evt.lat,
        lng: evt.lng,
        conflict: evt,
      });
    }
  }

  for (const adm of params.adminStats) {
    const hay = `${adm.shapeName} ${adm.countryName.zh} ${adm.countryName.en} ${adm.adm0Iso3}`.toLowerCase();
    if (hay.includes(q)) {
      hits.push({
        kind: 'admin',
        id: adm.featureKey,
        title: { zh: `${adm.shapeName}（Tier ${adm.tier}）`, en: `${adm.shapeName} (Tier ${adm.tier})` },
        subtitle: {
          zh: `${adm.countryName.zh} · 累计流离失所 ${adm.displaced.toLocaleString()}`,
          en: `${adm.countryName.en} · Displaced ${adm.displaced.toLocaleString()}`,
        },
        lat: adm.lat,
        lng: adm.lng,
        tier: adm.tier,
      });
    }
  }

  for (const red of params.redlines) {
    const hay = `${red.name.zh} ${red.name.en} ${red.region.zh} ${red.region.en}`.toLowerCase();
    if (hay.includes(q)) {
      hits.push({
        kind: 'redline',
        id: red.id,
        title: red.name,
        subtitle: red.region,
        lat: red.lat,
        lng: red.lng,
      });
    }
  }

  for (const aid of params.aidNodes) {
    const hay = `${aid.name.zh} ${aid.name.en} ${aid.orgType} ${aid.region.zh} ${aid.region.en}`.toLowerCase();
    if (hay.includes(q)) {
      hits.push({
        kind: 'aid',
        id: aid.id,
        title: aid.name,
        subtitle: {
          zh: `${aid.orgType} 核验救援站 · ${aid.region.zh}`,
          en: `${aid.orgType} Verified Hub · ${aid.region.en}`,
        },
        lat: aid.lat,
        lng: aid.lng,
      });
    }
  }

  for (const blk of params.blackouts) {
    const hay = `${blk.regionName.zh} ${blk.regionName.en}`.toLowerCase();
    if (hay.includes(q)) {
      hits.push({
        kind: 'blackout',
        id: blk.id,
        title: blk.regionName,
        subtitle: {
          zh: `通信断联受影响 ~${blk.affectedPopulationEst.toLocaleString()} 人`,
          en: `~${blk.affectedPopulationEst.toLocaleString()} affected by blackout`,
        },
        lat: blk.lat,
        lng: blk.lng,
      });
    }
  }

  return hits.slice(0, 12);
}

export interface GeocodePlaceHit {
  id: string;
  name: string;
  subtitle: string;
  countryCode: string;
  lat: number;
  lng: number;
  source: string;
}

export interface ResilientLocationFix {
  ok: boolean;
  lat: number;
  lng: number;
  accuracyMeters?: number;
  accuracyKm?: number;
  method: 'browser_gps' | 'geoip_offline' | 'loopback_fallback';
  city?: string;
  countryCode?: string;
  note?: string;
}

/**
 * 全球全天候四层安全定位解析（永不阻塞报错）：
 * L1: 安全上下文下调用原生 GPS/Wi-Fi;
 * L2: 若非 HTTPS 或被拒/超时，立刻透明退回本机同源离线 DB-IP GeoIP 查询 (/api/v1/locate/ip，零第三方外传)。
 */
export async function locateClientResilient(): Promise<ResilientLocationFix> {
  if (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof navigator !== 'undefined' &&
    'geolocation' in navigator
  ) {
    try {
      const gpsPos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 5500,
          maximumAge: 60000,
        });
      });
      return {
        ok: true,
        lat: Number(gpsPos.coords.latitude.toFixed(5)),
        lng: Number(gpsPos.coords.longitude.toFixed(5)),
        accuracyMeters: Math.round(gpsPos.coords.accuracy),
        method: 'browser_gps',
      };
    } catch {
      // 权限拒绝/GPS 信号弱/超时时无缝降级至本地同源 GeoIP
    }
  }

  if (isStaticShowcaseHost()) {
    return {
      ok: true,
      lat: 31.5017,
      lng: 34.4668,
      accuracyKm: 25,
      method: 'loopback_fallback',
      city: 'Gaza',
      countryCode: 'PSE',
    };
  }
  try {
    const res = await fetch('./api/v1/locate/ip', {
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.lat === 'number' && typeof data.lng === 'number') {
        return {
          ok: true,
          lat: Number(data.lat),
          lng: Number(data.lng),
          accuracyKm: Number(data.accuracyKm ?? 15),
          method: data.method === 'geoip_offline' ? 'geoip_offline' : 'loopback_fallback',
          city: String(data.city ?? ''),
          countryCode: String(data.countryCode ?? ''),
          note: String(data.note ?? ''),
        };
      }
    }
  } catch {
    // 断网极端降级
  }

  return {
    ok: true,
    lat: 31.5017,
    lng: 34.4668,
    accuracyKm: 25,
    method: 'loopback_fallback',
    city: 'Gaza',
    countryCode: 'PSE',
  };
}

/** 全球任意语言地名/街道/坐标搜索 (/api/v1/geocode -> GeoNames 离线 7w+城市 + OSM Photon 街道库) */
export async function geocodeGlobalPlaces(query: string, lang: Language): Promise<GeocodePlaceHit[]> {
  const q = query.trim();
  if (!q) return [];
  if (isStaticShowcaseHost()) {
    return [];
  }
  try {
    const qs = new URLSearchParams({ q, lang, limit: '8' });
    const res = await fetch(`./api/v1/geocode?${qs.toString()}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const payload = await res.json();
      return (payload.results ?? []) as GeocodePlaceHit[];
    }
  } catch {
    // ignore
  }
  return [];
}

/** 从本地缓存 OSM z14 矢量层动态查询起点周围真实医院、诊所、避难所与站点 */
export async function fetchNearbyAidPois(
  lat: number,
  lng: number,
  radiusKm = 12,
): Promise<import('../types/schema').NearbyOsmAidPoi[]> {
  if (isStaticShowcaseHost()) {
    return [];
  }
  try {
    const qs = new URLSearchParams({
      lat: lat.toFixed(5),
      lng: lng.toFixed(5),
      radiusKm: String(radiusKm),
    });
    const res = await fetch(`./api/v1/aid/nearby?${qs.toString()}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const payload = await res.json();
      return (payload.pois ?? []) as import('../types/schema').NearbyOsmAidPoi[];
    }
  } catch {
    // 断网降级回内置全局人道据点
  }
  return [];
}

/** 点击街道密集点云查询邻近实拍证据与微区上下文 */
export async function fetchPointCloudContext(
  lat: number,
  lng: number,
): Promise<{
  nearbyMedia: Array<{
    id: string;
    mediaType: string;
    titleZh: string;
    titleEn: string;
    capturedAt: string;
    lat: number;
    lng: number;
  }>;
}> {
  if (isStaticShowcaseHost()) {
    return { nearbyMedia: [] };
  }
  try {
    const qs = new URLSearchParams({ lat: lat.toFixed(5), lng: lng.toFixed(5) });
    const res = await fetch(`./api/v1/pointcloud/lookup?${qs.toString()}`, {
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // ignore
  }
  return { nearbyMedia: [] };
}

/** 请求同源后端真实 OSM 街道网络 A* 安全避险路径 */
export async function fetchSafeStreetRoute(params: {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  hazards: Array<{ lat: number; lng: number; bufferKm: number }>;
}): Promise<{
  usedRoadGraph: boolean;
  routeDistanceKm: number;
  estimatedWalkMinutes: number;
  estimatedDriveMinutes: number;
  avoidedHazards: number;
  waypoints: [number, number][];
} | null> {
  if (isStaticShowcaseHost()) {
    return null;
  }
  try {
    const res = await fetch('./api/v1/route/safe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // ignore
  }
  return null;
}

/** 读取或即时翻译某条视频的双语字幕轨 */
export async function fetchVideoSubtitles(
  mediaId: string,
  lang: Language,
): Promise<import('../types/schema').VideoSubtitlesResponse | null> {
  try {
    const res = await fetch(
      `./api/v1/media/${encodeURIComponent(mediaId)}/subtitles?lang=${encodeURIComponent(lang)}`,
      { signal: AbortSignal.timeout(6500) },
    );
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // ignore
  }
  return null;
}

/** 动态摘要/事件的多语批量翻译缓存请求 */
const LOCAL_TR_CACHE_PREFIX = 'lifeline_tr_v1_';
export async function translateDynamicTexts(
  targetLang: Language,
  items: Array<{ key: string; text: string }>,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (targetLang === 'zh' || targetLang === 'en' || items.length === 0) return out;

  const missing: Array<{ key: string; text: string }> = [];
  for (const it of items) {
    try {
      const cached = window.localStorage.getItem(`${LOCAL_TR_CACHE_PREFIX}${targetLang}_${it.key}`);
      if (cached) {
        out[it.key] = cached;
        continue;
      }
    } catch {
      // ignore
    }
    missing.push(it);
  }
  if (missing.length === 0) return out;

  try {
    const res = await fetch('./api/v1/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetLang, texts: missing.slice(0, 12) }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = await res.json();
      const map = (data.translations ?? {}) as Record<string, string>;
      for (const [k, v] of Object.entries(map)) {
        if (v) {
          out[k] = v;
          try {
            window.localStorage.setItem(`${LOCAL_TR_CACHE_PREFIX}${targetLang}_${k}`, v);
          } catch {
            // ignore
          }
        }
      }
    }
  } catch {
    // ignore
  }
  return out;
}

/**
 * 按当前屏幕视野与时间拉动条区间懒加载“实拍现场证据”数据库视图，支持断网优雅回退。
 */
export async function fetchEvidenceViewport(params: {
  west: number;
  south: number;
  east: number;
  north: number;
  zoom: number;
  mediaType?: MediaEvidenceKind | 'ALL';
  fromDate?: string;
  toDate?: string;
  lang?: Language;
  signal?: AbortSignal;
}): Promise<MediaViewportResponse> {
  if (isStaticShowcaseHost()) {
    return {
      mode: 'points',
      totalInViewport: 0,
      totalCatalogCount: 0,
      clusters: [],
      items: [],
    };
  }
  const qs = new URLSearchParams({
    west: params.west.toFixed(4),
    south: params.south.toFixed(4),
    east: params.east.toFixed(4),
    north: params.north.toFixed(4),
    zoom: params.zoom.toFixed(2),
    media_type: params.mediaType ?? 'ALL',
    lang: params.lang ?? 'zh',
  });
  if (params.fromDate) qs.set('from_date', params.fromDate);
  if (params.toDate) qs.set('to_date', params.toDate);
  try {
    const res = await fetch(`./api/v1/media/viewport?${qs.toString()}`, {
      signal: params.signal ?? AbortSignal.timeout(4500),
    });
    if (res.ok) {
      return (await res.json()) as MediaViewportResponse;
    }
  } catch {
    // 断网或主动中断时返回空真实集合，绝不合成无影像假点
  }

  return {
    mode: 'points',
    totalInViewport: 0,
    totalCatalogCount: 0,
    clusters: [],
    items: [],
  };
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, MapPin, ShieldAlert } from 'lucide-react';
import type {
  AdminSeverityStat,
  AppSettings,
  BlackoutZone,
  ConflictEvent,
  CostConversionMode,
  FieldMediaItem,
  LayerVisibility,
  MediaEvidenceKind,
  MultiFilterState,
  PatrolStrategy,
  TimeWindow,
} from '../types/schema';
import type { SafeRoutePlan } from '../utils/civilianTools';
import {
  computeAdminSeverityData,
  computeSilentCrisisScore,
  computeTimelineLinkedMetrics,
  filterConflicts,
  loadInjuredPointCloudBinary,
  loadKilledPointCloudBinary,
  loadObservatoryDataset,
  resolveDayIndexBounds,
  summarizeWindowMetrics,
  type ObservatoryDataset,
  type SearchHit,
} from '../utils/dataService';
import { pickText, SHELL_COPY } from '../i18n/multilingualPack';
import { isStaticShowcaseHost } from '../utils/offlineTiles';
import { MapLibreObservatory, type ScaleOverlayConfig } from './MapLibreObservatory';
import { TopBar } from './TopBar';
import { ControlHub } from './ControlHub';
import { TimelineSparklineDock } from './TimelineSparklineDock';
import { ConflictDrawer } from './ConflictDrawer';
import { AidCenterModal } from './AidCenterModal';
import { FieldEvidenceModal } from './FieldEvidenceModal';
import { SettingsModal } from './SettingsModal';
import { OnboardingTour } from './OnboardingTour';

interface MainObservatoryProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenSos: () => void;
  onTriggerPanic: () => void;
}

const COST_MODES: CostConversionMode[] = ['schools', 'vaccines', 'grain_tons'];

const IODA_COUNTRY_ANCHORS: Record<string, { lat: number; lng: number; zh: string; en: string }> = {
  PS: { lat: 31.49, lng: 34.44, zh: '巴勒斯坦 / 加沙', en: 'Palestine / Gaza' },
  LB: { lat: 33.85, lng: 35.51, zh: '黎巴嫩全境路由', en: 'Lebanon National Routing' },
  UA: { lat: 49.42, lng: 34.95, zh: '乌克兰东部及南部骨干网', en: 'Ukraine East/South Backbone' },
  SD: { lat: 13.63, lng: 25.35, zh: '苏丹达尔富尔与喀土穆', en: 'Sudan Darfur & Khartoum' },
  SS: { lat: 4.85, lng: 31.58, zh: '南苏丹朱巴', en: 'South Sudan Juba' },
  MM: { lat: 22.38, lng: 95.32, zh: '缅甸实皆与全国链路', en: 'Myanmar Sagaing & National' },
  SY: { lat: 35.93, lng: 36.63, zh: '叙利亚北部骨干节点', en: 'Northern Syria Backbone' },
  YE: { lat: 15.37, lng: 44.19, zh: '也门萨那与荷台达光缆', en: 'Yemen Sanaa & Red Sea' },
  HT: { lat: 18.59, lng: -72.31, zh: '海地太子港基站', en: 'Haiti Port-au-Prince' },
  CD: { lat: -1.66, lng: 29.22, zh: '刚果(金)北基伍', en: 'DR Congo North Kivu' },
  SO: { lat: 2.05, lng: 45.32, zh: '索马里摩加迪沙', en: 'Somalia Mogadishu' },
  ET: { lat: 13.5, lng: 39.48, zh: '埃塞俄比亚提格雷', en: 'Ethiopia Tigray' },
  ML: { lat: 12.64, lng: -8.0, zh: '马里中部骨干网', en: 'Mali Central Backbone' },
};

export const MainObservatory: React.FC<MainObservatoryProps> = ({
  settings,
  onUpdateSettings,
  onOpenSos,
  onTriggerPanic,
}) => {
  const { lang, appMode, cameraMode, baseTheme, alwaysShowEvidence, graphicGuardDefault, lowPowerMode, onboardingDone } =
    settings;
  const shell = SHELL_COPY[lang] ?? SHELL_COPY.en;

  const [dataset, setDataset] = useState<ObservatoryDataset | null>(null);
  const [killedBuffer, setKilledBuffer] = useState<ArrayBuffer | null>(null);
  const [injuredBuffer, setInjuredBuffer] = useState<ArrayBuffer | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [zenMode, setZenMode] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => !onboardingDone);

  // 默认开启核心 1:1 点云 + 真实边界 + 医疗红线 + 救援站点 + 实拍图钉，零筛选直接呈现完整态势
  const [layers, setLayers] = useState<LayerVisibility>({
    pointCloud: true,
    pointCloudInjured: false,
    conflicts: true,
    heatmap: false,
    adminChoropleth: true,
    redlines: true,
    aidNodes: true,
    blackouts: true,
    silentCrisisOnly: false,
  });

  const [filterState, setFilterState] = useState<MultiFilterState>({
    conflictTypes: [],
    credibilities: [],
    theaterKey: 'ALL',
    minCivilianToll: 0,
  });

  const [timeWindow, setTimeWindow] = useState<TimeWindow>('1y');
  const [customDateRange, setCustomDateRange] = useState<[string, string]>([
    '2025-12-03',
    '2026-12-02',
  ]);
  const [playbackDayCursor, setPlaybackDayCursor] = useState<number | null>(null);
  const [isPlayingTimeline, setIsPlayingTimeline] = useState<boolean>(false);
  const [costMode, setCostMode] = useState<CostConversionMode>('schools');

  const [activeRecords, setActiveRecords] = useState<ConflictEvent[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<ConflictEvent | null>(null);
  const [scaleOverlay, setScaleOverlay] = useState<ScaleOverlayConfig | null>(null);

  const [isPatrolling, setIsPatrolling] = useState<boolean>(false);
  const [patrolStrategy, setPatrolStrategy] = useState<PatrolStrategy>('latest');
  const [patrolIndex, setPatrolIndex] = useState<number>(0);
  const [flyToTarget, setFlyToTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    nonce: number;
  } | null>(null);

  const [aidModalOpen, setAidModalOpen] = useState<boolean>(false);
  const [aidModalInitialTab, setAidModalInitialTab] = useState<
    'router' | 'fieldkit' | 'survival' | 'family' | 'glimmer' | 'offline'
  >('fieldkit');
  const [pinPickMode, setPinPickMode] = useState<boolean>(false);
  const [pickedMapOrigin, setPickedMapOrigin] = useState<{
    lat: number;
    lng: number;
    nonce: number;
  } | null>(null);

  const [evidenceFilter, setEvidenceFilter] = useState<MediaEvidenceKind | 'ALL'>('ALL');
  const [evidenceStats, setEvidenceStats] = useState<{
    viewportCount: number;
    catalogTotal: number;
    byType?: Record<string, number>;
  }>({
    viewportCount: 0,
    catalogTotal: 0,
  });
  const [selectedEvidence, setSelectedEvidence] = useState<FieldMediaItem | null>(null);
  const [activeSafeRoute, setActiveSafeRoute] = useState<SafeRoutePlan | null>(null);
  const [orbitTarget, setOrbitTarget] = useState<{ lat: number; lng: number; nonce: number } | null>(null);
  const [mapViewportCenter, setMapViewportCenter] = useState<{ lat: number; lng: number }>({
    lat: 31.5017,
    lng: 34.4668,
  });

  useEffect(() => {
    let active = true;
    loadObservatoryDataset()
      .then((res) => {
        if (!active) return;
        setDataset(res);
        if (res.dailyTrends.length > 0) {
          setCustomDateRange([
            res.dailyTrends[0].date,
            res.dailyTrends[res.dailyTrends.length - 1].date,
          ]);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load Lifeline data');
      });

    loadKilledPointCloudBinary()
      .then((buf) => {
        if (active) setKilledBuffer(buf);
      })
      .catch(() => {});

    if (!isStaticShowcaseHost()) {
      fetch('./api/v1/media/stats')
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => {
          if (active && s?.totalCatalogCount) {
            setEvidenceStats((prev) => ({
              ...prev,
              catalogTotal: Number(s.totalCatalogCount),
              byType: (s.byType ?? {}) as Record<string, number>,
            }));
          }
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!layers.pointCloudInjured || injuredBuffer !== null) return;
    let active = true;
    loadInjuredPointCloudBinary()
      .then((buf) => {
        if (active) setInjuredBuffer(buf);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [layers.pointCloudInjured, injuredBuffer]);

  const filteredConflicts = useMemo(() => {
    if (!dataset) return [];
    return filterConflicts({
      events: dataset.conflicts,
      trends: dataset.dailyTrends,
      timeWindow,
      customDateRange,
      playbackDayCursor,
      filterState,
      silentCrisisOnly: layers.silentCrisisOnly,
    });
  }, [dataset, timeWindow, customDateRange, playbackDayCursor, filterState, layers.silentCrisisOnly]);

  const { rankedStats: adminStats, enrichedGeoJson } = useMemo(() => {
    if (!dataset) {
      return {
        rankedStats: [],
        enrichedGeoJson: { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection,
      };
    }
    return computeAdminSeverityData(filteredConflicts, dataset.adminRegions);
  }, [dataset, filteredConflicts]);

  // 将 IODA 实时 critical/warning 级国家级断网遥测直接叠加至地图“信息黑洞区”脉冲图层
  const liveMergedBlackouts = useMemo<BlackoutZone[]>(() => {
    if (!dataset) return [];
    const base = [...dataset.blackouts];
    const alerts = dataset.liveTelemetry?.iodaAlerts ?? [];
    const seenCountry = new Set<string>();
    for (const al of alerts) {
      if (al.level !== 'critical' && al.level !== 'warning') continue;
      const iso2 = (al.countryIso2 || '').toUpperCase();
      if (!iso2 || seenCountry.has(iso2)) continue;
      const anchor = IODA_COUNTRY_ANCHORS[iso2];
      if (!anchor) continue;
      seenCountry.add(iso2);
      const nearExisting = base.some(
        (b) => Math.hypot(b.lat - anchor.lat, b.lng - anchor.lng) < 2.2,
      );
      if (nearExisting) continue;
      base.push({
        id: `ioda-live-${iso2}`,
        regionName: {
          zh: `${anchor.zh} (IODA ${al.level.toUpperCase()})`,
          en: `${anchor.en} (IODA ${al.level.toUpperCase()})`,
        },
        lat: anchor.lat,
        lng: anchor.lng,
        radiusKm: al.level === 'critical' ? 95 : 55,
        severity: al.level === 'critical' ? 'total_blackout' : 'severe_throttling',
        startedAt: (al.timeUtc || '').slice(0, 10) || dataset.liveTelemetry.updatedAt.slice(0, 10),
        affectedPopulationEst: 650000,
        note: {
          zh: `Georgia Tech IODA 实时遥测：${al.entityName} (${al.datasource.toUpperCase()}) 连通骤降至 ${al.value ?? 'N/A'}（基线 ${al.historyValue ?? 'N/A'}）。`,
          en: `Georgia Tech IODA live telemetry: ${al.entityName} (${al.datasource.toUpperCase()}) dropped to ${al.value ?? 'N/A'} vs baseline ${al.historyValue ?? 'N/A'}.`,
        },
        sourceUrl: `https://ioda.inetintel.cc.gatech.edu/country/${iso2}`,
      });
    }
    return base;
  }, [dataset]);

  const dayBounds = useMemo(
    () =>
      resolveDayIndexBounds(
        timeWindow,
        customDateRange,
        dataset?.dailyTrends ?? [],
        playbackDayCursor,
      ),
    [timeWindow, customDateRange, dataset?.dailyTrends, playbackDayCursor],
  );

  const metrics = useMemo(() => {
    const base = summarizeWindowMetrics(filteredConflicts, dataset?.redlines ?? []);
    return computeTimelineLinkedMetrics(
      base,
      dataset?.dailyTrends ?? [],
      dayBounds,
      playbackDayCursor,
      filterState.theaterKey !== 'ALL' || filterState.conflictTypes.length > 0,
    );
  }, [filteredConflicts, dataset?.redlines, dataset?.dailyTrends, dayBounds, playbackDayCursor, filterState]);

  // 时间轴滑块防抖游标：拖动期间点云 Shader 与本地图钉实时 60fps 响应，松手静置 380ms 后再平滑发起 /viewport 远端查询
  const [settledDayCursor, setSettledDayCursor] = useState<number | null>(null);
  useEffect(() => {
    if (isPlayingTimeline) return;
    if (playbackDayCursor === null) {
      setSettledDayCursor(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setSettledDayCursor(playbackDayCursor);
    }, 380);
    return () => window.clearTimeout(timer);
  }, [playbackDayCursor, isPlayingTimeline]);

  // 后端接口查询窗口：高速拖动与播放期间冻结远端请求防止取消风暴，仅以本地 playbackCutoffDate 即时裁剪
  const mediaDateWindow = useMemo(() => {
    const trends = dataset?.dailyTrends ?? [];
    if (trends.length === 0) return undefined;
    if (!isPlayingTimeline && settledDayCursor !== null && trends[settledDayCursor]) {
      return { fromDate: '', toDate: trends[settledDayCursor].date };
    }
    if (timeWindow === 'custom') {
      return { fromDate: customDateRange[0], toDate: customDateRange[1] };
    }
    if (timeWindow === '7d' || timeWindow === '30d') {
      const startPt = trends[Math.max(0, dayBounds.minDayIdx)];
      return { fromDate: startPt?.date ?? '', toDate: trends[trends.length - 1].date };
    }
    return undefined;
  }, [dataset?.dailyTrends, isPlayingTimeline, settledDayCursor, timeWindow, customDateRange, dayBounds.minDayIdx]);

  const playbackCutoffDate = useMemo(() => {
    if (playbackDayCursor === null || !dataset?.dailyTrends.length) return undefined;
    return dataset.dailyTrends[playbackDayCursor]?.date;
  }, [playbackDayCursor, dataset?.dailyTrends]);

  const patrolPool = useMemo(() => {
    const arr = [...filteredConflicts];
    if (patrolStrategy === 'severest') {
      arr.sort((a, b) => b.casualties.civilianVerifiedMin - a.casualties.civilianVerifiedMin);
    } else if (patrolStrategy === 'silent_crisis') {
      arr.sort((a, b) => computeSilentCrisisScore(b) - computeSilentCrisisScore(a));
    } else {
      arr.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }
    return arr;
  }, [filteredConflicts, patrolStrategy]);

  const patrolFocus = patrolPool.length > 0 ? patrolPool[patrolIndex % patrolPool.length] : null;

  useEffect(() => {
    if (!isPatrolling || patrolPool.length === 0) return;
    const focus = patrolPool[patrolIndex % patrolPool.length];
    if (focus) {
      setFlyToTarget({
        lat: focus.lat,
        lng: focus.lng,
        zoom: cameraMode === 'street_3d' ? 14.3 : 7.8,
        nonce: Date.now(),
      });
    }
    const timer = window.setTimeout(() => {
      setPatrolIndex((prev) => (prev + 1) % patrolPool.length);
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [isPatrolling, patrolIndex, patrolPool, cameraMode]);

  useEffect(() => {
    if (!isPlayingTimeline || !dataset || dataset.dailyTrends.length === 0) return;
    const totalDays = dataset.dailyTrends.length;
    setPlaybackDayCursor((prev) => (prev === null || prev >= totalDays - 1 ? 14 : prev));

    const timer = window.setInterval(() => {
      setPlaybackDayCursor((prev) => {
        const cur = prev ?? 14;
        if (cur >= totalDays - 1) return 14;
        return Math.min(totalDays - 1, cur + 6);
      });
    }, 220);
    return () => window.clearInterval(timer);
  }, [isPlayingTimeline, dataset]);

  const pausePatrolOnManualAction = useCallback(() => {
    setIsPatrolling(false);
  }, []);

  const mainElRef = useRef<HTMLElement | null>(null);
  const topChromeRef = useRef<HTMLDivElement | null>(null);
  const bottomChromeRef = useRef<HTMLDivElement | null>(null);

  // 动态测量顶栏下缘与底部时间轴上缘，实时计算全屏控件/侧边抽屉/图层弹窗安全间距，彻底杜绝任何视口尺寸下重叠
  useEffect(() => {
    const syncSafeChromeBounds = () => {
      const rootEl = mainElRef.current;
      if (!rootEl) return;
      const rootRect = rootEl.getBoundingClientRect();
      const topBottom = topChromeRef.current
        ? Math.max(0, topChromeRef.current.getBoundingClientRect().bottom - rootRect.top)
        : 64;
      const bottomRect = !zenMode ? bottomChromeRef.current?.getBoundingClientRect() : null;
      const bottomOccupied = bottomRect && bottomRect.height > 0 ? Math.max(0, rootRect.bottom - bottomRect.top) : 0;

      const safeTop = Math.round(topBottom + 8);
      const safeBottom = Math.round(bottomOccupied > 0 ? bottomOccupied + 12 : 16);
      const hubMaxH = Math.max(200, Math.round(rootRect.height - safeTop - safeBottom - 8));

      rootEl.style.setProperty('--lf-safe-top', `${safeTop}px`);
      rootEl.style.setProperty('--lf-safe-bottom', `${safeBottom}px`);
      rootEl.style.setProperty('--lf-hub-max-h', `${hubMaxH}px`);
    };

    syncSafeChromeBounds();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSafeChromeBounds) : null;
    if (ro) {
      if (mainElRef.current) ro.observe(mainElRef.current);
      if (topChromeRef.current) ro.observe(topChromeRef.current);
      if (bottomChromeRef.current) ro.observe(bottomChromeRef.current);
    }
    window.addEventListener('resize', syncSafeChromeBounds);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncSafeChromeBounds);
    };
  }, [dataset, zenMode, pinPickMode, activeSafeRoute]);

  // 按下 Esc 时遵循窗口层级：优先逐级收起最上层弹窗/实拍查看器/案卷抽屉，避免直接误跳伪装屏
  useEffect(() => {
    const onCloseTopUi = () => {
      if (selectedEvidence) {
        setSelectedEvidence(null);
        setOrbitTarget(null);
        return;
      }
      if (aidModalOpen) {
        setAidModalOpen(false);
        return;
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        return;
      }
      if (selectedEvent) {
        setSelectedEvent(null);
        setActiveRecords([]);
        setScaleOverlay(null);
        return;
      }
      if (showOnboarding) {
        setShowOnboarding(false);
      }
    };
    window.addEventListener('lifeline:close-top-ui', onCloseTopUi);
    return () => window.removeEventListener('lifeline:close-top-ui', onCloseTopUi);
  }, [selectedEvidence, aidModalOpen, settingsOpen, selectedEvent, showOnboarding]);

  const handleToggleLayer = (key: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectConflict = useCallback(
    (evt: ConflictEvent) => {
      setIsPatrolling(false);
      setActiveRecords([evt]);
      setSelectedEvent(evt);
      setFlyToTarget({
        lat: evt.lat,
        lng: evt.lng,
        zoom: cameraMode === 'street_3d' ? 14.5 : 10.6,
        nonce: Date.now(),
      });
    },
    [cameraMode],
  );

  const handleSelectClusterOrProvince = useCallback((events: ConflictEvent[]) => {
    if (events.length === 0) return;
    setIsPatrolling(false);
    setActiveRecords(events);
    setSelectedEvent(events[0]);
  }, []);

  const handleStepGlobalEvent = useCallback(
    (dir: 'prev' | 'next') => {
      if (patrolPool.length === 0) return;
      const curIdx = selectedEvent ? patrolPool.findIndex((e) => e.id === selectedEvent.id) : 0;
      const base = curIdx >= 0 ? curIdx : 0;
      const nextIdx =
        dir === 'next'
          ? (base + 1) % patrolPool.length
          : (base - 1 + patrolPool.length) % patrolPool.length;
      const target = patrolPool[nextIdx];
      setActiveRecords([target]);
      setSelectedEvent(target);
      setPatrolIndex(nextIdx);
      setFlyToTarget({
        lat: target.lat,
        lng: target.lng,
        zoom: cameraMode === 'street_3d' ? 14.4 : 10.2,
        nonce: Date.now(),
      });
    },
    [patrolPool, selectedEvent, cameraMode],
  );

  const handleStepPatrol = (dir: 'prev' | 'next') => {
    if (patrolPool.length === 0) return;
    setPatrolIndex((prev) => {
      const next =
        dir === 'next'
          ? (prev + 1) % patrolPool.length
          : (prev - 1 + patrolPool.length) % patrolPool.length;
      const target = patrolPool[next];
      if (target) {
        setFlyToTarget({ lat: target.lat, lng: target.lng, zoom: 8.8, nonce: Date.now() });
      }
      return next;
    });
  };

  const handleSelectSearchHit = (hit: SearchHit) => {
    setIsPatrolling(false);
    setFlyToTarget({
      lat: hit.lat,
      lng: hit.lng,
      zoom: hit.kind === 'redline' || hit.kind === 'aid' ? 14.2 : 11.4,
      nonce: Date.now(),
    });
    if (hit.conflict) {
      setActiveRecords([hit.conflict]);
      setSelectedEvent(hit.conflict);
    } else if (hit.kind === 'admin' && dataset) {
      const matched = filteredConflicts.filter((c) => `${c.adm0Iso3}::${c.adminRegionName}` === hit.id);
      if (matched.length > 0) {
        setActiveRecords(matched);
        setSelectedEvent(matched[0]);
      }
    }
  };

  const handleFlyToAdminStat = (stat: AdminSeverityStat) => {
    setIsPatrolling(false);
    setFlyToTarget({
      lat: stat.lat,
      lng: stat.lng,
      zoom: 9.2,
      nonce: Date.now(),
    });
    const matched = filteredConflicts.filter((c) => `${c.adm0Iso3}::${c.adminRegionName}` === stat.featureKey);
    if (matched.length > 0) {
      setActiveRecords(matched);
      setSelectedEvent(matched[0]);
    }
  };

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#07090E] text-slate-100 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <ShieldAlert className="h-10 w-10 text-rose-400" />
        <p className="text-sm text-slate-300 max-w-md">{loadError}</p>
        <button
          type="button"
          onClick={onOpenSos}
          className="lf-ctrl bg-emerald-500 text-slate-950 font-semibold px-4 py-2 text-xs"
        >
          Open Offline SOS Channel (/sos)
        </button>
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="min-h-screen bg-[#07090E] text-slate-200 flex items-center justify-center gap-3 text-xs">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
        <span>{shell.brandTitle} · Loading 3D Observatory & 1:1 Witness Point Cloud…</span>
      </div>
    );
  }

  return (
    <main
      ref={mainElRef}
      className={`relative h-screen w-screen overflow-hidden bg-[#040811]${zenMode ? ' lf-zen-mode' : ''}`}
    >
      <MapLibreObservatory
        lang={lang}
        cameraMode={cameraMode}
        baseTheme={baseTheme}
        lowPowerMode={lowPowerMode}
        layers={layers}
        conflicts={filteredConflicts}
        allConflicts={dataset.conflicts}
        adminGeoJson={enrichedGeoJson}
        aidNodes={dataset.aidNodes}
        blackouts={liveMergedBlackouts}
        redlines={dataset.redlines}
        pointCloudMeta={dataset.pointCloudMeta}
        killedBuffer={killedBuffer}
        injuredBuffer={injuredBuffer}
        dayRange={[dayBounds.minDayIdx, dayBounds.maxDayIdx]}
        dateWindow={mediaDateWindow}
        playbackCutoffDate={playbackCutoffDate}
        selectedEvent={selectedEvent}
        flyToTarget={flyToTarget}
        scaleOverlay={scaleOverlay}
        evidenceMode={alwaysShowEvidence}
        evidenceFilter={evidenceFilter}
        activeSafeRoute={activeSafeRoute}
        orbitTarget={orbitTarget}
        pinPickMode={pinPickMode}
        onPickOriginOnMap={(lat, lng) => {
          setPinPickMode(false);
          setPickedMapOrigin({ lat, lng, nonce: Date.now() });
          setAidModalInitialTab('fieldkit');
          setAidModalOpen(true);
        }}
        onViewportCenterChange={setMapViewportCenter}
        onSelectConflict={handleSelectConflict}
        onSelectClusterOrProvince={handleSelectClusterOrProvince}
            onSelectEvidenceItem={(item) => setSelectedEvidence(item)}
            onEvidenceStatsUpdate={(s) => setEvidenceStats((prev) => ({ ...prev, ...s }))}
            onStopOrbit={() => setOrbitTarget(null)}
        onUserInteract={pausePatrolOnManualAction}
      />

      {/* 极简四区毛玻璃布局（超过 85% 画布留白给精密 3D 地图） */}
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-3 gap-2">
        <div ref={topChromeRef} className="flex flex-col items-start gap-1.5 w-full">
          <TopBar
            lang={lang}
            appMode={appMode}
            meta={dataset.meta}
            fromCache={dataset.fromCache}
            civilianMin={metrics.civilianMin}
            displaced={metrics.displaced}
            dailyCostUsd={metrics.dailyCostUsd}
            windowDays={dayBounds.windowDays}
            costMode={costMode}
            zenMode={zenMode}
            alwaysShowEvidence={alwaysShowEvidence}
            evidenceCatalogCount={evidenceStats.catalogTotal}
            allConflicts={dataset.conflicts}
            adminStats={adminStats}
            aidNodes={dataset.aidNodes}
            redlines={dataset.redlines}
            blackouts={liveMergedBlackouts}
            onToggleCostMode={() =>
              setCostMode((prev) => COST_MODES[(COST_MODES.indexOf(prev) + 1) % COST_MODES.length])
            }
            onToggleZenMode={() => setZenMode((v) => !v)}
            onToggleEvidence={() => onUpdateSettings({ alwaysShowEvidence: !alwaysShowEvidence })}
            onOpenSettings={() => setSettingsOpen(true)}
            onTriggerPanic={onTriggerPanic}
            onOpenAidCenter={() => {
              setAidModalInitialTab('fieldkit');
              setAidModalOpen(true);
            }}
            onSelectSearchHit={handleSelectSearchHit}
            onFlyToCoordinates={(lat, lng, zoom) => {
              setIsPatrolling(false);
              setFlyToTarget({ lat, lng, zoom: zoom ?? 13.8, nonce: Date.now() });
            }}
          />

          {/* 地图直接点击选择避险起点提示条 */}
          {pinPickMode && (
            <div className="pointer-events-auto lf-panel-outer rounded-[16px] px-3.5 py-2 flex items-center gap-3 text-xs border border-sky-400/50">
              <MapPin className="h-4 w-4 text-sky-300 animate-bounce" />
              <span className="text-sky-100 font-semibold">{shell.locatePinActiveHint}</span>
              <button
                type="button"
                onClick={() => {
                  setPinPickMode(false);
                  setAidModalOpen(true);
                }}
                className="lf-ctrl bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] text-white"
              >
                {shell.cancelLabel}
              </button>
            </div>
          )}

          {/* 避险路径状态条 */}
          {activeSafeRoute && !zenMode && (
            <div className="pointer-events-auto lf-panel-outer rounded-[16px] px-3.5 py-1.5 flex items-center gap-2 text-[11px] border border-emerald-500/35">
              <span className="text-emerald-300 font-semibold">
                {activeSafeRoute.usedRoadGraph ? `✓ ${shell.realStreetRouteTag} · ` : ''}
                {pickText(activeSafeRoute.targetAid.name, lang)} ({Math.round(activeSafeRoute.bearingDeg)}° ·{' '}
                {activeSafeRoute.routeDistanceKm.toFixed(1)} km / ~{activeSafeRoute.estimatedWalkMinutes} min)
              </span>
              <button
                type="button"
                onClick={() => setActiveSafeRoute(null)}
                className="lf-ctrl bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10px] text-slate-200"
              >
                ×
              </button>
            </div>
          )}
        </div>

        {/* 左侧精简 4 大分组控制停靠栏（所有零碎开关收纳到二级弹窗中） */}
        <ControlHub
          lang={lang}
          appMode={appMode}
          zenMode={zenMode}
          cameraMode={cameraMode}
          baseTheme={baseTheme}
          alwaysShowEvidence={alwaysShowEvidence}
          evidenceFilter={evidenceFilter}
          evidenceTypeCounts={evidenceStats.byType}
          layers={layers}
          filterState={filterState}
          adminStats={adminStats}
          filteredConflicts={filteredConflicts}
          isPatrolling={isPatrolling}
          patrolStrategy={patrolStrategy}
          patrolFocus={patrolFocus}
          onChangeCameraMode={(m) => onUpdateSettings({ cameraMode: m })}
          onChangeBaseTheme={(t) => onUpdateSettings({ baseTheme: t })}
          onToggleAlwaysEvidence={() => onUpdateSettings({ alwaysShowEvidence: !alwaysShowEvidence })}
          onChangeEvidenceFilter={setEvidenceFilter}
          onToggleLayer={handleToggleLayer}
          onChangeFilterState={setFilterState}
          onTogglePatrol={() => setIsPatrolling((v) => !v)}
          onChangePatrolStrategy={setPatrolStrategy}
          onStepPatrol={handleStepPatrol}
          onFlyToAdminStat={handleFlyToAdminStat}
          onOpenDossier={handleSelectConflict}
          onReplayOnboarding={() => setShowOnboarding(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* 底部统一“从过去到现在”全时空联动滑杆 */}
        <div ref={bottomChromeRef} className="w-full shrink-0">
          <TimelineSparklineDock
            lang={lang}
            zenMode={zenMode}
            trends={dataset.dailyTrends}
            timeWindow={timeWindow}
            customDateRange={customDateRange}
            playbackDayCursor={playbackDayCursor}
            filteredCount={filteredConflicts.length}
            dailyCostUsd={metrics.dailyCostUsd}
            isPlayingTimeline={isPlayingTimeline}
            evidenceViewportCount={evidenceStats.viewportCount}
            onChangeTimeWindow={(w) => {
              setIsPlayingTimeline(false);
              setPlaybackDayCursor(null);
              setTimeWindow(w);
            }}
            onChangeCustomRange={setCustomDateRange}
            onTogglePlayTimeline={() => setIsPlayingTimeline((v) => !v)}
            onScrubToDayIndex={(idx) => {
              if (idx === null) setIsPlayingTimeline(false);
              setPlaybackDayCursor(idx);
            }}
          />
        </div>
      </div>

      {/* 首次进入互动引导（弹窗/抽屉开启时自动让位，绝不遮挡实证档案与设置中心） */}
      <OnboardingTour
        lang={lang}
        isOpen={showOnboarding && !zenMode && !settingsOpen && !aidModalOpen && !selectedEvidence && !selectedEvent}
        onTryStep={(idx) => {
          if (idx === 0) {
            setFlyToTarget({ lat: 31.5017, lng: 34.4668, zoom: 15.8, nonce: Date.now() });
            setPlaybackDayCursor(180);
          } else if (idx === 1) {
            onUpdateSettings({ alwaysShowEvidence: true });
            setFlyToTarget({ lat: 31.512, lng: 34.458, zoom: 15.6, nonce: Date.now() });
          } else {
            setAidModalInitialTab('fieldkit');
            setAidModalOpen(true);
            setShowOnboarding(false);
            onUpdateSettings({ onboardingDone: true });
          }
        }}
        onComplete={() => {
          setShowOnboarding(false);
          onUpdateSettings({ onboardingDone: true });
        }}
      />

      {/* 全局设置中心 */}
      <SettingsModal
        isOpen={settingsOpen}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onReplayOnboarding={() => setShowOnboarding(true)}
        onOpenOfflinePacks={() => {
          setAidModalInitialTab('offline');
          setAidModalOpen(true);
        }}
        onClose={() => setSettingsOpen(false)}
      />

      {/* 右侧战区深度档案抽屉 */}
      <ConflictDrawer
        lang={lang}
        records={activeRecords}
        selectedEvent={selectedEvent}
        aidNodes={dataset.aidNodes}
        scaleOverlayActive={Boolean(scaleOverlay)}
        onSelectRecord={setSelectedEvent}
        onStepGlobalEvent={handleStepGlobalEvent}
        onToggleScaleOverlay={setScaleOverlay}
        onInspectEvidenceForEvent={(evt) => {
          setSelectedEvent(null);
          setActiveRecords([]);
          onUpdateSettings({ alwaysShowEvidence: true });
          setFlyToTarget({ lat: evt.lat, lng: evt.lng, zoom: 13.8, nonce: Date.now() });
        }}
        onSelectEvidenceItem={(item) => setSelectedEvidence(item)}
        onOrbitEvent3D={(evt) => {
          setSelectedEvent(null);
          setOrbitTarget({ lat: evt.lat, lng: evt.lng, nonce: Date.now() });
        }}
        onClose={() => {
          setSelectedEvent(null);
          setActiveRecords([]);
          setScaleOverlay(null);
        }}
      />

      {/* 四重全球无盲区安全逃生路线与平民应急生命线 */}
      <AidCenterModal
        lang={lang}
        isOpen={aidModalOpen}
        initialTab={aidModalInitialTab}
        pickedMapOrigin={pickedMapOrigin}
        mapViewportCenter={mapViewportCenter}
        aidNodes={dataset.aidNodes}
        redlines={dataset.redlines}
        blackouts={liveMergedBlackouts}
        humanitarianPlans={dataset.liveTelemetry.humanitarianPlans}
        selectedEvent={selectedEvent}
        activeSafeRoute={activeSafeRoute}
        onShowSafeRoute={(plan) => setActiveSafeRoute(plan)}
        onRequestMapPinPick={() => setPinPickMode(true)}
        onClose={() => setAidModalOpen(false)}
        onOpenSos={() => {
          setAidModalOpen(false);
          onOpenSos();
        }}
      />

      {/* 实拍现场证据查看弹窗（含实时多语双语字幕视频/360°全景/3D环绕） */}
      <FieldEvidenceModal
        lang={lang}
        graphicGuardDefault={graphicGuardDefault}
        item={selectedEvidence}
        isOrbiting={Boolean(orbitTarget)}
        onStartOrbit3D={(item) => {
          setOrbitTarget({ lat: item.lat, lng: item.lng, nonce: Date.now() });
        }}
        onStopOrbit3D={() => setOrbitTarget(null)}
        onClose={() => {
          setSelectedEvidence(null);
          setOrbitTarget(null);
        }}
      />
    </main>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  EyeOff,
  Flame,
  Globe2,
  HeartHandshake,
  MapPin,
  Maximize2,
  Minimize2,
  Radio,
  School,
  Search,
  Settings,
  Syringe,
  Wheat,
  X,
} from 'lucide-react';
import type {
  AdminSeverityStat,
  AidNode,
  AppMode,
  BlackoutZone,
  ConflictEvent,
  CostConversionMode,
  DatasetMeta,
  HumanitarianRedline,
  Language,
} from '../types/schema';
import { convertCostToHumanitarian, UI_COPY } from '../i18n/translations';
import { pickText, SHELL_COPY } from '../i18n/multilingualPack';
import { geocodeGlobalPlaces, searchObservatoryEntities, type GeocodePlaceHit, type SearchHit } from '../utils/dataService';

interface TopBarProps {
  lang: Language;
  appMode: AppMode;
  meta: DatasetMeta;
  fromCache: boolean;
  civilianMin: number;
  displaced: number;
  dailyCostUsd: number;
  windowDays: number;
  costMode: CostConversionMode;
  zenMode: boolean;
  alwaysShowEvidence: boolean;
  evidenceCatalogCount?: number;
  allConflicts: ConflictEvent[];
  adminStats: AdminSeverityStat[];
  aidNodes: AidNode[];
  redlines: HumanitarianRedline[];
  blackouts: BlackoutZone[];
  onToggleCostMode: () => void;
  onToggleZenMode: () => void;
  onToggleEvidence: () => void;
  onOpenSettings: () => void;
  onTriggerPanic: () => void;
  onOpenAidCenter: () => void;
  onSelectSearchHit: (hit: SearchHit) => void;
  onFlyToCoordinates: (lat: number, lng: number, zoom?: number) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  lang,
  appMode,
  meta,
  fromCache,
  civilianMin,
  displaced,
  dailyCostUsd,
  windowDays,
  costMode,
  zenMode,
  alwaysShowEvidence,
  evidenceCatalogCount = 0,
  allConflicts,
  adminStats,
  aidNodes,
  redlines,
  blackouts,
  onToggleCostMode,
  onToggleZenMode,
  onToggleEvidence,
  onOpenSettings,
  onTriggerPanic,
  onOpenAidCenter,
  onSelectSearchHit,
  onFlyToCoordinates,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [globalPlaces, setGlobalPlaces] = useState<GeocodePlaceHit[]>([]);
  const copy = UI_COPY[lang];
  const shell = SHELL_COPY[lang] ?? SHELL_COPY.en;
  const converted = convertCostToHumanitarian(dailyCostUsd, windowDays, costMode);

  const quickHotspots = [
    { id: 'hs-gaza', label: { zh: '加沙城', en: 'Gaza City', ar: 'غزة', uk: 'Газа', ru: 'Газа', fr: 'Gaza', es: 'Gaza', my: 'ဂါဇာ' }, lat: 31.5017, lng: 34.4668, zoom: 15.8 },
    { id: 'hs-kharkiv', label: { zh: '哈尔科夫', en: 'Kharkiv', ar: 'خاركيف', uk: 'Харків', ru: 'Харьков', fr: 'Kharkiv', es: 'Járkov', my: 'ခါကိဗ်' }, lat: 49.9935, lng: 36.2304, zoom: 15.2 },
    { id: 'hs-khartoum', label: { zh: '喀土穆', en: 'Khartoum', ar: 'الخرطوم', uk: 'Хартум', ru: 'Хартум', fr: 'Khartoum', es: 'Jartum', my: 'ခါတွမ်း' }, lat: 15.5007, lng: 32.5599, zoom: 15.0 },
    { id: 'hs-beirut', label: { zh: '贝鲁特', en: 'Beirut', ar: 'بيروت', uk: 'Бейрут', ru: 'Бейрут', fr: 'Beyrouth', es: 'Beirut', my: 'ဘေရွတ်' }, lat: 33.8938, lng: 35.5018, zoom: 15.0 },
    { id: 'hs-sagaing', label: { zh: '实皆-曼德勒', en: 'Sagaing', ar: 'ساغينغ', uk: 'Сагайн', ru: 'Сагайн', fr: 'Sagaing', es: 'Sagaing', my: 'စစ်ကိုင်း' }, lat: 21.8787, lng: 95.9797, zoom: 14.5 },
  ];

  const unitLabel =
    costMode === 'schools'
      ? copy.stats.schoolsUnit
      : costMode === 'vaccines'
        ? copy.stats.vaccinesUnit
        : copy.stats.grainUnit;

  const CostIcon = costMode === 'schools' ? School : costMode === 'vaccines' ? Syringe : Wheat;

  const localHits = useMemo(
    () =>
      searchObservatoryEntities({
        query: searchQuery,
        conflicts: allConflicts,
        adminStats,
        aidNodes,
        redlines,
        blackouts,
        lang,
      }),
    [searchQuery, allConflicts, adminStats, aidNodes, redlines, blackouts, lang],
  );

  // 全局任意国家/街道实时搜索防抖
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setGlobalPlaces([]);
      return;
    }
    const timer = window.setTimeout(() => {
      geocodeGlobalPlaces(q, lang).then(setGlobalPlaces).catch(() => {});
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchQuery, lang]);

  // 右上角黄金固定区（包含最显眼的 一键清屏 / 设置 / 速隐）：非清屏态随顶栏弹性排版零遮挡，清屏态固定右上角恢复（RTL 自动对齐左上角）
  const topRightPinnedControls = (
    <div
      className={
        zenMode
          ? 'pointer-events-none fixed top-3 right-3 rtl:right-auto rtl:left-3 z-50 flex items-center gap-1.5'
          : 'pointer-events-none shrink-0 flex items-center justify-end gap-1.5'
      }
    >
      {!zenMode && (
        <>
          <button
            type="button"
            onClick={onTriggerPanic}
            className="pointer-events-auto lf-panel-outer rounded-[16px] px-2.5 py-2 text-[11px] font-medium text-slate-300 hover:text-white transition inline-flex items-center gap-1.5"
            title={`${shell.panicBtn} (Esc)`}
          >
            <EyeOff className="h-3.5 w-3.5 text-slate-400" />
            <span className="hidden lg:inline">{shell.panicBtn}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="pointer-events-auto lf-panel-outer rounded-[16px] px-2.5 py-2 text-[11px] font-medium text-slate-100 hover:border-emerald-400/40 transition inline-flex items-center gap-1.5"
            title={shell.settingsBtn}
          >
            <Settings className="h-3.5 w-3.5 text-emerald-300" />
            <span className="hidden md:inline">{shell.settingsBtn}</span>
          </button>
        </>
      )}

      <button
        type="button"
        onClick={onToggleZenMode}
        className={`pointer-events-auto lf-panel-outer rounded-[16px] px-3 py-2 text-[11px] font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap ${
          zenMode
            ? 'border-emerald-400/50 text-emerald-200'
            : 'text-slate-100 hover:border-sky-400/45'
        }`}
        title={zenMode ? shell.restoreHud : shell.clearHud}
      >
        {zenMode ? <Minimize2 className="h-3.5 w-3.5 text-emerald-300" /> : <Maximize2 className="h-3.5 w-3.5 text-sky-300" />}
        <span>{zenMode ? shell.restoreHud : shell.clearHud}</span>
      </button>
    </div>
  );

  if (zenMode) {
    return topRightPinnedControls;
  }

  return (
    <header className="pointer-events-none shrink-0 w-full flex flex-wrap sm:flex-nowrap items-start justify-between gap-1.5 sm:gap-2">
      <div className="pointer-events-auto lf-panel-outer w-full sm:flex-1 sm:min-w-0 max-w-[1280px] px-2.5 sm:px-3 py-1.5 sm:py-2 flex flex-wrap 2xl:flex-nowrap items-center justify-between gap-1.5 sm:gap-2">
        {/* 左侧：生命线品牌与统一全球检索栏 */}
        <div className="basis-full 2xl:basis-auto flex items-center gap-2 min-w-0 sm:min-w-[280px] 2xl:flex-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center lf-ctrl bg-emerald-950/60 border border-emerald-500/30 text-emerald-300">
            <Radio className="h-4 w-4" />
          </div>
          <div className="hidden sm:block shrink-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-xs sm:text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">{shell.brandTitle}</h1>
              {fromCache && (
                <span className="lf-ctrl bg-sky-500/15 border border-sky-400/30 px-1.5 py-0.5 text-[9px] text-sky-200">
                  Offline
                </span>
              )}
            </div>
            <p className="hidden 2xl:block text-[10px] text-slate-400 truncate max-w-[200px]">{shell.brandSub}</p>
          </div>

          {/* 全局任意国家/街道/红线/实拍统一搜索框 */}
          <div className="relative flex-1 min-w-[130px] max-w-sm">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={shell.searchPlaceholder}
                className="lf-ctrl w-full bg-black/45 border border-white/10 focus:border-emerald-400/50 pl-8 pr-7 py-1.5 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setGlobalPlaces([]);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {searchFocused && searchQuery.trim().length === 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-50 lf-panel-outer rounded-[16px] p-2 space-y-1.5">
                  <div className="text-[10px] font-mono text-slate-400 px-1">{shell.hotspotsLabel}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {quickHotspots.map((hs) => (
                      <button
                        key={hs.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onFlyToCoordinates(hs.lat, hs.lng, hs.zoom);
                          setSearchFocused(false);
                        }}
                        className="lf-ctrl bg-white/[0.06] hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-400/45 px-2.5 py-1 text-[10.5px] font-medium text-slate-100 inline-flex items-center gap-1 transition"
                      >
                        <MapPin className="h-3 w-3 text-rose-400" />
                        <span>{pickText(hs.label, lang)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(localHits.length > 0 || globalPlaces.length > 0) && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-50 lf-panel-outer rounded-[16px] p-1.5 max-h-72 overflow-y-auto space-y-1">
                  {localHits.map((hit) => (
                    <button
                      key={`loc-${hit.kind}-${hit.id}`}
                      type="button"
                      onClick={() => {
                        onSelectSearchHit(hit);
                        setSearchQuery('');
                      }}
                      className="lf-ctrl w-full text-left px-2.5 py-1.5 hover:bg-white/10 flex items-center justify-between gap-2 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-100 truncate">
                          {pickText(hit.title, lang)}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {pickText(hit.subtitle, lang)}
                        </div>
                      </div>
                      <span className="text-[9px] font-mono text-emerald-300 shrink-0 uppercase">{hit.kind}</span>
                    </button>
                  ))}

                  {globalPlaces.map((gp) => (
                    <button
                      key={`geo-${gp.id}`}
                      type="button"
                      onClick={() => {
                        onFlyToCoordinates(gp.lat, gp.lng, 13.8);
                        setSearchQuery('');
                      }}
                      className="lf-ctrl w-full text-left px-2.5 py-1.5 hover:bg-white/10 flex items-center justify-between gap-2 transition"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-slate-100 truncate">{gp.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">{gp.subtitle}</div>
                        </div>
                      </div>
                      <span className="text-[9px] font-mono text-sky-300 shrink-0">{gp.countryCode || gp.source}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 中部：核心反战代价摘要（克制双胶囊，简约模式下更留白） */}
          <div className="hidden md:flex items-center gap-1.5 shrink-0">
            <div className="lf-ctrl bg-white/[0.04] border border-white/[0.07] px-2.5 py-1 flex items-center gap-1.5">
              <Flame className="h-3 w-3 text-rose-400 shrink-0" />
              <div className="font-mono">
                <div className="text-[9px] text-slate-400 leading-none">{copy.stats.civilianMin}</div>
                <div className="text-[11px] font-semibold text-rose-300 mt-0.5">{civilianMin.toLocaleString()}+</div>
              </div>
            </div>

            {appMode === 'pro' && (
              <div className="hidden 2xl:flex lf-ctrl bg-white/[0.04] border border-white/[0.07] px-2.5 py-1 items-center gap-1.5">
                <Globe2 className="h-3 w-3 text-amber-400 shrink-0" />
                <div className="font-mono">
                  <div className="text-[9px] text-slate-400 leading-none">{copy.stats.displaced}</div>
                  <div className="text-[11px] font-semibold text-amber-200 mt-0.5">
                    {(displaced / 1_000_000).toFixed(2)}M
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleCostMode}
              title={pickText(meta.methodologyNote, lang)}
              className="lf-ctrl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/25 px-2.5 py-1 flex items-center gap-1.5 text-left transition"
            >
              <CostIcon className="h-3 w-3 text-amber-300 shrink-0" />
              <div className="font-mono">
                <div className="text-[9px] text-amber-200/80 leading-none">{copy.stats.warCostLabel}</div>
                <div className="text-[11px] font-semibold text-amber-200 mt-0.5 whitespace-nowrap">
                  ≈ {converted.value.toLocaleString()} {unitLabel}
                </div>
              </div>
            </button>
          </div>

          {/* 右侧核心突出的两大主行动按键：全时空实拍常显 + 避险逃生生命线 */}
          <div className="w-full sm:w-auto flex items-center justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleEvidence}
              className={`lf-ctrl flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] font-semibold border transition whitespace-nowrap ${
                alwaysShowEvidence
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                  : 'border-white/15 bg-white/[0.05] text-slate-300 hover:bg-white/10'
              }`}
            >
              <Camera className="h-3.5 w-3.5 text-sky-300 shrink-0" />
              <span className="truncate">{alwaysShowEvidence ? shell.evidenceAlwaysBtn : shell.evidenceHiddenBtn}</span>
              {evidenceCatalogCount > 0 && (
                <span className="hidden xl:inline font-mono text-[10px] text-sky-300">
                  ({evidenceCatalogCount.toLocaleString()})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenAidCenter}
              className="lf-ctrl flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-2.5 sm:px-3 py-1.5 text-[11px] transition whitespace-nowrap"
            >
              <HeartHandshake className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{shell.aidRouteBtn}</span>
            </button>
          </div>
        </div>
      {topRightPinnedControls}
    </header>
  );
};

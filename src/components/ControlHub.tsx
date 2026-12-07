import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Filter,
  Flame,
  Globe,
  Hospital,
  Layers,
  Map as MapIcon,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Satellite,
  Sparkles,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AdminSeverityStat,
  AppMode,
  ConflictEvent,
  ConflictType,
  CredibilityLevel,
  Language,
  LayerVisibility,
  MapBaseTheme,
  MapCameraMode,
  MediaEvidenceKind,
  MultiFilterState,
  PatrolStrategy,
} from '../types/schema';
import {
  CONFLICT_TYPE_LABELS,
  CREDIBILITY_LABELS,
  THEATER_FILTER_OPTIONS,
  UI_COPY,
} from '../i18n/translations';
import { pickText, SHELL_COPY } from '../i18n/multilingualPack';

interface ControlHubProps {
  lang: Language;
  appMode: AppMode;
  zenMode: boolean;
  cameraMode: MapCameraMode;
  baseTheme: MapBaseTheme;
  alwaysShowEvidence: boolean;
  evidenceFilter: MediaEvidenceKind | 'ALL';
  evidenceTypeCounts?: Record<string, number>;
  layers: LayerVisibility;
  filterState: MultiFilterState;
  adminStats: AdminSeverityStat[];
  filteredConflicts: ConflictEvent[];
  isPatrolling: boolean;
  patrolStrategy: PatrolStrategy;
  patrolFocus: ConflictEvent | null;
  onChangeCameraMode: (mode: MapCameraMode) => void;
  onChangeBaseTheme: (theme: MapBaseTheme) => void;
  onToggleAlwaysEvidence: () => void;
  onChangeEvidenceFilter: (kind: MediaEvidenceKind | 'ALL') => void;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  onChangeFilterState: (next: MultiFilterState) => void;
  onTogglePatrol: () => void;
  onChangePatrolStrategy: (s: PatrolStrategy) => void;
  onStepPatrol: (dir: 'prev' | 'next') => void;
  onFlyToAdminStat: (stat: AdminSeverityStat) => void;
  onOpenDossier: (event: ConflictEvent) => void;
  onReplayOnboarding: () => void;
  onOpenSettings: () => void;
}

type HubGroup = 'mapLayers' | 'filters' | 'regions' | 'guide' | null;

const CONFLICT_TYPE_KEYS: ConflictType[] = ['airstrike', 'ground_battle', 'humanitarian_crisis', 'border_skirmish'];
const CREDIBILITY_KEYS: CredibilityLevel[] = [
  'multi_source_verified',
  'satellite_confirmed',
  'blackout_underestimate',
  'single_source_pending',
];

export const ControlHub: React.FC<ControlHubProps> = ({
  lang,
  appMode,
  zenMode,
  cameraMode,
  baseTheme,
  alwaysShowEvidence,
  evidenceFilter,
  evidenceTypeCounts,
  layers,
  filterState,
  adminStats,
  filteredConflicts,
  isPatrolling,
  patrolStrategy,
  patrolFocus,
  onChangeCameraMode,
  onChangeBaseTheme,
  onToggleAlwaysEvidence,
  onChangeEvidenceFilter,
  onToggleLayer,
  onChangeFilterState,
  onTogglePatrol,
  onChangePatrolStrategy,
  onStepPatrol,
  onFlyToAdminStat,
  onOpenDossier,
  onReplayOnboarding,
  onOpenSettings,
}) => {
  const [activeGroup, setActiveGroup] = useState<HubGroup>(null);

  useEffect(() => {
    const onCloseTopUi = () => setActiveGroup(null);
    window.addEventListener('lifeline:close-top-ui', onCloseTopUi);
    return () => window.removeEventListener('lifeline:close-top-ui', onCloseTopUi);
  }, []);

  if (zenMode) return null;

  const shell = SHELL_COPY[lang] ?? SHELL_COPY.en;
  const copy = UI_COPY[lang];

  const hasActiveFilters =
    filterState.conflictTypes.length > 0 ||
    filterState.credibilities.length > 0 ||
    filterState.theaterKey !== 'ALL' ||
    filterState.minCivilianToll > 0;

  const groups: Array<{
    id: Exclude<HubGroup, null>;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: boolean;
  }> = [
    { id: 'mapLayers', label: shell.groupMapLayers, icon: Layers },
    ...(appMode === 'pro'
      ? [{ id: 'filters' as const, label: shell.groupFilters, icon: Filter, badge: hasActiveFilters }]
      : []),
    { id: 'regions', label: shell.groupRegions, icon: Radio },
    { id: 'guide', label: shell.groupGuide, icon: BookOpen },
  ];

  const toggleGroup = (id: Exclude<HubGroup, null>) => {
    setActiveGroup((prev) => (prev === id ? null : id));
  };

  const toggleTypeFilter = (type: ConflictType) => {
    const exists = filterState.conflictTypes.includes(type);
    const next = exists
      ? filterState.conflictTypes.filter((t) => t !== type)
      : [...filterState.conflictTypes, type];
    onChangeFilterState({ ...filterState, conflictTypes: next });
  };

  const toggleCredFilter = (cred: CredibilityLevel) => {
    const exists = filterState.credibilities.includes(cred);
    const next = exists
      ? filterState.credibilities.filter((c) => c !== cred)
      : [...filterState.credibilities, cred];
    onChangeFilterState({ ...filterState, credibilities: next });
  };

  const toggleLayerBtn = (
    key: keyof LayerVisibility,
    label: string,
    icon: React.ReactNode,
  ) => {
    const on = layers[key];
    return (
      <button
        key={key}
        type="button"
        onClick={() => onToggleLayer(key)}
        className={`lf-ctrl w-full px-3 py-2 flex items-center justify-between gap-2 text-[11px] border transition ${
          on
            ? 'border-white/20 bg-white/[0.08] text-slate-100 font-medium'
            : 'border-white/[0.06] bg-white/[0.02] text-slate-400 hover:bg-white/[0.06]'
        }`}
      >
        <span className="flex items-center gap-2 truncate">
          {icon}
          <span className="truncate">{label}</span>
        </span>
        <span className={`h-2 w-2 rounded-full shrink-0 ${on ? 'bg-emerald-400' : 'bg-slate-600'}`} />
      </button>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex items-stretch justify-start pointer-events-none pt-1 overflow-hidden">
      <div className="flex items-start gap-2.5 h-full max-h-full">
        {/* 左侧精简大分组图标停靠栏（默认折叠，保留 >85% 纯净地图视野） */}
        <div className="pointer-events-auto lf-panel-outer p-1.5 flex flex-col gap-1.5 shrink-0">
          {groups.map((g) => {
            const Icon = g.icon;
            const active = activeGroup === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => toggleGroup(g.id)}
                title={g.label}
                className={`relative lf-ctrl px-2.5 py-2.5 flex flex-col items-center gap-1 text-[10px] font-medium transition ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-400/45'
                    : 'text-slate-300 hover:bg-white/10 border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="hidden sm:block min-w-[54px] max-w-[78px] truncate leading-tight text-center">{g.label}</span>
                {g.badge && (
                  <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-rose-400" />
                )}
              </button>
            );
          })}
        </div>

        {/* 对应大分组的统一圆角二级毛玻璃弹窗（严格受安全区 --lf-hub-max-h 高度约束，永不压盖时间轴） */}
        {activeGroup && (
          <div
            data-lf-popover="true"
            style={{ maxHeight: 'var(--lf-hub-max-h, calc(100vh - 280px))' }}
            className="pointer-events-auto lf-panel-outer w-[min(368px,calc(100vw-82px))] flex flex-col overflow-hidden text-xs"
          >
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2">
              <span className="font-bold text-slate-100 text-xs">
                {groups.find((g) => g.id === activeGroup)?.label}
              </span>
              <button
                type="button"
                onClick={() => setActiveGroup(null)}
                className="lf-ctrl p-1 text-slate-400 hover:text-white hover:bg-white/10 transition"
                aria-label="Close group popover"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="p-3 overflow-y-auto space-y-2.5">
              {activeGroup === 'mapLayers' && (
                <>
                  {/* 视角与 Apple 风格主题（换行排版保证多语标签零截断） */}
                  <div className="lf-card-inner p-2.5 space-y-2">
                    <div className="text-[10.5px] text-slate-400 font-medium">{shell.mapCameraSection}</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['globe_3d', shell.cameraGlobeOpt, Globe],
                          ['street_3d', shell.cameraStreetOpt, Compass],
                          ['flat_2d', shell.cameraFlatOpt, MapIcon],
                        ] as const
                      ).map(([mode, lbl, Icon]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => onChangeCameraMode(mode)}
                          className={`lf-ctrl py-1.5 px-1.5 flex flex-col items-center justify-center gap-1 text-[10px] leading-tight text-center border transition ${
                            cameraMode === mode
                              ? 'border-sky-400/60 bg-sky-500/20 text-sky-100 font-semibold'
                              : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="break-words">{lbl}</span>
                        </button>
                      ))}
                    </div>

                    <div className="text-[10.5px] text-slate-400 font-medium pt-0.5">
                      {shell.mapThemeSection}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['dark_apple', shell.themeDarkApple, Radio],
                          ['day_apple', shell.themeDayApple, Sun],
                          ['satellite_hybrid', shell.themeSatHybrid, Satellite],
                        ] as const
                      ).map(([tId, lbl, Icon]) => (
                        <button
                          key={tId}
                          type="button"
                          onClick={() => onChangeBaseTheme(tId)}
                          className={`lf-ctrl py-1.5 px-1.5 flex flex-col items-center justify-center gap-1 text-[10px] leading-tight text-center border transition ${
                            baseTheme === tId
                              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100 font-semibold'
                              : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="break-words">{lbl}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 实拍地图标常驻筛选 */}
                  <div className="lf-card-inner p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-sky-200 flex items-center gap-1.5 min-w-0 truncate">
                        <Camera className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{shell.evidenceBadgeTitle}</span>
                      </span>
                      <button
                        type="button"
                        onClick={onToggleAlwaysEvidence}
                        className={`lf-ctrl px-2 py-0.5 text-[10px] font-semibold border shrink-0 ${
                          alwaysShowEvidence
                            ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                            : 'bg-white/5 border-white/10 text-slate-400'
                        }`}
                      >
                        {alwaysShowEvidence ? shell.evidenceAlwaysOnShort : shell.evidenceHiddenShort}
                      </button>
                    </div>
                    {alwaysShowEvidence && (
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            ['ALL', shell.evidenceFilterAll, undefined],
                            ['photo', shell.evidenceFilterPhoto, evidenceTypeCounts?.photo],
                            ['video', shell.evidenceFilterVideo, evidenceTypeCounts?.video],
                            ['pano_360', shell.evidenceFilterPano, evidenceTypeCounts?.pano_360],
                          ] as const
                        )
                          .filter(([k, _lbl, cnt]) => k === 'ALL' || (evidenceTypeCounts ? (cnt ?? 0) > 0 : true))
                          .map(([k, lbl, cnt]) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => onChangeEvidenceFilter(k)}
                              className={`lf-ctrl px-2 py-1 text-[10px] border transition ${
                                evidenceFilter === k
                                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-100 font-semibold'
                                  : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                              }`}
                            >
                              {lbl}
                              {typeof cnt === 'number' && cnt > 0 ? ` (${cnt})` : ''}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* 空间图层叠加 */}
                  <div className="lf-card-inner p-3 space-y-1.5">
                    <div className="text-[10.5px] text-slate-400 font-medium mb-1">{shell.spatialLayersTitle}</div>
                    {toggleLayerBtn(
                      'pointCloud',
                      copy.layers.pointCloud,
                      <Sparkles className="h-3.5 w-3.5 text-rose-400" />,
                    )}
                    {appMode === 'pro' &&
                      toggleLayerBtn(
                        'pointCloudInjured',
                        copy.layers.pointCloudInjured,
                        <Flame className="h-3.5 w-3.5 text-amber-300" />,
                      )}
                    {toggleLayerBtn(
                      'redlines',
                      copy.layers.redlines,
                      <Hospital className="h-3.5 w-3.5 text-rose-400" />,
                    )}
                    {toggleLayerBtn(
                      'aidNodes',
                      copy.layers.aidNodes,
                      <Globe className="h-3.5 w-3.5 text-emerald-400" />,
                    )}
                    {appMode === 'pro' && (
                      <>
                        {toggleLayerBtn(
                          'conflicts',
                          copy.layers.conflicts,
                          <Radio className="h-3.5 w-3.5 text-amber-300" />,
                        )}
                        {toggleLayerBtn(
                          'adminChoropleth',
                          copy.layers.adminChoropleth,
                          <Layers className="h-3.5 w-3.5 text-slate-300" />,
                        )}
                        {toggleLayerBtn(
                          'blackouts',
                          copy.layers.blackouts,
                          <WifiOff className="h-3.5 w-3.5 text-slate-300" />,
                        )}
                        {toggleLayerBtn(
                          'heatmap',
                          copy.layers.heatmap,
                          <Flame className="h-3.5 w-3.5 text-rose-400" />,
                        )}
                      </>
                    )}
                  </div>
                </>
              )}

              {activeGroup === 'filters' && (
                <div className="space-y-3">
                  <div className="lf-card-inner p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-200">{copy.filters.conflictTypeTitle}</span>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeFilterState({
                              conflictTypes: [],
                              credibilities: [],
                              theaterKey: 'ALL',
                              minCivilianToll: 0,
                            })
                          }
                          className="text-[10px] text-rose-300 hover:underline flex items-center gap-1"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {copy.filters.resetFilters}
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CONFLICT_TYPE_KEYS.map((t) => {
                        const on = filterState.conflictTypes.includes(t);
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => toggleTypeFilter(t)}
                            className={`lf-ctrl px-2.5 py-1 text-[10.5px] border transition ${
                              on
                                ? 'border-rose-400/60 bg-rose-500/20 text-rose-100 font-semibold'
                                : 'border-white/10 bg-white/[0.03] text-slate-300'
                            }`}
                          >
                            {pickText(CONFLICT_TYPE_LABELS[t], lang)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="lf-card-inner p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-200">{copy.filters.credibilityTitle}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {CREDIBILITY_KEYS.map((c) => {
                        const on = filterState.credibilities.includes(c);
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => toggleCredFilter(c)}
                            className={`lf-ctrl px-2.5 py-1 text-[10.5px] border transition ${
                              on
                                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100 font-semibold'
                                : 'border-white/10 bg-white/[0.03] text-slate-300'
                            }`}
                          >
                            {pickText(CREDIBILITY_LABELS[c], lang)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="lf-card-inner p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-200">{copy.filters.theaterTitle}</div>
                    <select
                      value={filterState.theaterKey}
                      onChange={(e) => onChangeFilterState({ ...filterState, theaterKey: e.target.value })}
                      className="lf-ctrl w-full bg-slate-900 border border-white/15 px-3 py-1.5 text-xs text-slate-100"
                    >
                      {THEATER_FILTER_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {pickText(opt.label, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {activeGroup === 'regions' && (
                <div className="space-y-3">
                  {/* 巡航控制 */}
                  <div className="lf-card-inner p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={onTogglePatrol}
                        className={`lf-ctrl px-3 py-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold border transition ${
                          isPatrolling
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                            : 'border-white/15 bg-white/10 text-slate-100 hover:bg-white/15'
                        }`}
                      >
                        {isPatrolling ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        <span>{isPatrolling ? copy.patrol.pause : copy.patrol.start}</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onStepPatrol('prev')}
                          className="lf-ctrl p-1.5 bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStepPatrol('next')}
                          className="lf-ctrl p-1.5 bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <select
                      value={patrolStrategy}
                      onChange={(e) => onChangePatrolStrategy(e.target.value as PatrolStrategy)}
                      className="lf-ctrl w-full bg-slate-900 border border-white/15 px-2.5 py-1.5 text-[11px] text-slate-100"
                    >
                      <option value="latest">{copy.patrol.strategyLatest}</option>
                      <option value="severest">{copy.patrol.strategySeverest}</option>
                      <option value="silent_crisis">{copy.patrol.strategySilent}</option>
                    </select>

                    {patrolFocus && (
                      <button
                        type="button"
                        onClick={() => onOpenDossier(patrolFocus)}
                        className="lf-ctrl w-full text-left px-2.5 py-2 bg-black/40 border border-white/10 hover:border-white/25 transition"
                      >
                        <div className="text-[11px] font-semibold text-slate-100 truncate">
                          {pickText(patrolFocus.districtName, lang)} · {pickText(patrolFocus.country, lang)}
                        </div>
                        <div className="text-[10px] text-emerald-300 mt-0.5">{copy.patrol.viewDetails} →</div>
                      </button>
                    )}
                  </div>

                  {/* Admin-1 排行榜 */}
                  <div className="lf-card-inner p-3 space-y-1.5">
                    <div className="text-[10.5px] text-slate-400 font-medium">
                      {shell.adminRegionsRankingTitle} ({filteredConflicts.length})
                    </div>
                    {adminStats.slice(0, 12).map((adm) => (
                      <button
                        key={adm.featureKey}
                        type="button"
                        onClick={() => {
                          onFlyToAdminStat(adm);
                          setActiveGroup(null);
                        }}
                        className="lf-ctrl w-full px-2.5 py-2 bg-white/[0.03] hover:bg-white/[0.09] border border-white/[0.06] flex items-center justify-between gap-2 text-left transition"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-slate-100 truncate">{adm.shapeName}</div>
                          <div className="text-[10px] text-slate-400 truncate">{pickText(adm.countryName, lang)}</div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div className="text-[11px] font-bold text-rose-300">{adm.killed.toLocaleString()}</div>
                          <div className="text-[9.5px] text-slate-400">T{adm.tier}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeGroup === 'guide' && (
                <div className="space-y-3">
                  <div className="lf-card-inner p-3.5 space-y-2 text-[11px] text-slate-300 leading-relaxed">
                    <div className="font-bold text-slate-100">{shell.brandTitle} v5.2</div>
                    <p>{copy.drawer.verifiedMinNote}</p>
                    <p className="text-emerald-300">{shell.antiTrackingNote}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveGroup(null);
                      onReplayOnboarding();
                    }}
                    className="lf-ctrl w-full py-2.5 px-3 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-semibold transition"
                  >
                    {shell.onboardingReplay}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveGroup(null);
                      onOpenSettings();
                    }}
                    className="lf-ctrl w-full py-2.5 px-3 bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 font-medium transition"
                  >
                    {shell.settingsTitle}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

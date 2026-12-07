import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Compass,
  Droplets,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  HeartHandshake,
  Layers,
  MapPin,
  Minus,
  Moon,
  Orbit,
  Pill,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
  Wheat,
  X,
} from 'lucide-react';
import type { AidNode, ConflictEvent, FieldMediaItem, Language } from '../types/schema';
import {
  CONFLICT_TYPE_LABELS,
  CORRIDOR_STATUS_LABELS,
  CREDIBILITY_LABELS,
  REFERENCE_CITIES,
  UI_COPY,
} from '../i18n/translations';
import {
  downloadTextFile,
  exportEventsToCSV,
  findNearestAidNodes,
} from '../utils/spatialUtils';
import { fetchEvidenceViewport, translateDynamicTexts } from '../utils/dataService';
import { fallbackZhEn, pickText, SHELL_COPY } from '../i18n/multilingualPack';
import type { ScaleOverlayConfig } from './MapLibreObservatory';

interface ConflictDrawerProps {
  lang: Language;
  records: ConflictEvent[];
  selectedEvent: ConflictEvent | null;
  aidNodes: AidNode[];
  scaleOverlayActive: boolean;
  onSelectRecord: (evt: ConflictEvent) => void;
  onStepGlobalEvent: (dir: 'prev' | 'next') => void;
  onToggleScaleOverlay: (cfg: ScaleOverlayConfig | null) => void;
  onInspectEvidenceForEvent?: (evt: ConflictEvent) => void;
  onSelectEvidenceItem?: (item: FieldMediaItem) => void;
  onOrbitEvent3D?: (evt: ConflictEvent) => void;
  onClose: () => void;
}

function getProportionalDotUnit(civilianToll: number): number {
  if (civilianToll <= 150) return 1;
  if (civilianToll <= 1500) return 10;
  if (civilianToll <= 7500) return 50;
  if (civilianToll <= 20000) return 150;
  if (civilianToll <= 60000) return 400;
  return 800;
}

export const ConflictDrawer: React.FC<ConflictDrawerProps> = ({
  lang: rawLang,
  records,
  selectedEvent,
  aidNodes,
  scaleOverlayActive,
  onSelectRecord,
  onStepGlobalEvent,
  onToggleScaleOverlay,
  onInspectEvidenceForEvent,
  onSelectEvidenceItem,
  onOrbitEvent3D,
  onClose,
}) => {
  const lang = fallbackZhEn(rawLang);
  const copy = UI_COPY[rawLang];
  const shell = SHELL_COPY[rawLang] ?? SHELL_COPY.en;
  const [selectedCityId, setSelectedCityId] = useState<string>(REFERENCE_CITIES[0].id);
  const [translatedSummary, setTranslatedSummary] = useState<string>('');
  const [translatedTitle, setTranslatedTitle] = useState<string>('');
  const [theaterMedia, setTheaterMedia] = useState<FieldMediaItem[]>([]);

  useEffect(() => {
    setTranslatedSummary('');
    setTranslatedTitle('');
    setTheaterMedia([]);
    if (!selectedEvent) return;
    let alive = true;
    fetchEvidenceViewport({
      west: Math.max(-180, selectedEvent.lng - 0.35),
      east: Math.min(180, selectedEvent.lng + 0.35),
      south: Math.max(-85, selectedEvent.lat - 0.35),
      north: Math.min(85, selectedEvent.lat + 0.35),
      zoom: 12.5,
      lang: rawLang,
    })
      .then((resp) => {
        if (!alive) return;
        const cleanItems = (resp.items ?? []).filter((it) => !it.graphicWarning && (it.microThumbUrl || it.thumbUrl));
        setTheaterMedia(cleanItems.slice(0, 4));
      })
      .catch(() => {});

    if (rawLang !== 'zh' && rawLang !== 'en') {
      translateDynamicTexts(rawLang, [
        { key: `${selectedEvent.id}_title`, text: selectedEvent.districtName.en },
        { key: `${selectedEvent.id}_summary`, text: selectedEvent.summary.en },
      ]).then((res) => {
        if (!alive) return;
        if (res[`${selectedEvent.id}_title`]) setTranslatedTitle(res[`${selectedEvent.id}_title`]);
        if (res[`${selectedEvent.id}_summary`]) setTranslatedSummary(res[`${selectedEvent.id}_summary`]);
      });
    }
    return () => {
      alive = false;
    };
  }, [selectedEvent?.id, rawLang]);

  // 键盘左右方向键快速切换档案事件
  useEffect(() => {
    if (!selectedEvent) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onStepGlobalEvent('prev');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onStepGlobalEvent('next');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedEvent, onStepGlobalEvent]);

  const refCity = useMemo(
    () => REFERENCE_CITIES.find((c) => c.id === selectedCityId) ?? REFERENCE_CITIES[0],
    [selectedCityId],
  );

  // 若开启实景圆圈叠加，随事件或参照城市切换同步更新地图圈层
  useEffect(() => {
    if (!selectedEvent) return;
    if (scaleOverlayActive) {
      onToggleScaleOverlay({
        lat: selectedEvent.lat,
        lng: selectedEvent.lng,
        impactKm: selectedEvent.impactRadiusKm,
        refKm: refCity.coreRadiusKm,
        refLabel: refCity.name[lang],
      });
    }
  }, [selectedEvent, refCity, lang, scaleOverlayActive, onToggleScaleOverlay]);

  const nearestAid = useMemo(() => {
    if (!selectedEvent) return [];
    return findNearestAidNodes(selectedEvent.lat, selectedEvent.lng, aidNodes, 4);
  }, [selectedEvent, aidNodes]);

  if (!selectedEvent) return null;

  const credInfo = CREDIBILITY_LABELS[selectedEvent.credibility];
  const typeInfo = CONFLICT_TYPE_LABELS[selectedEvent.type];

  const dotUnit = getProportionalDotUnit(selectedEvent.casualties.civilianVerifiedMin);
  const classroomsCount = Math.max(
    1,
    Math.round(selectedEvent.casualties.civilianVerifiedMin / 35),
  );
  const totalPopSeg = Math.max(
    1,
    selectedEvent.casualties.civilianVerifiedMin + selectedEvent.casualties.missingEstimated,
  );
  const adultVerified = Math.max(
    0,
    selectedEvent.casualties.civilianVerifiedMin -
      selectedEvent.casualties.childrenEstimated -
      selectedEvent.casualties.elderlyEstimated,
  );

  const postLightRemaining = Math.max(2, 100 - selectedEvent.nightLightDropPercent);

  const handleToggleOverlayButton = () => {
    if (scaleOverlayActive) {
      onToggleScaleOverlay(null);
    } else {
      onToggleScaleOverlay({
        lat: selectedEvent.lat,
        lng: selectedEvent.lng,
        impactKm: selectedEvent.impactRadiusKm,
        refKm: refCity.coreRadiusKm,
        refLabel: refCity.name[lang],
      });
    }
  };

  const priceTrend = selectedEvent.essentialPrices.trend ?? 'worsening';

  return (
    <aside
      className="fixed inset-x-0 sm:left-auto sm:right-3 z-40 w-full sm:w-[430px] lg:w-[465px] lf-conflict-drawer lf-panel-outer rounded-none sm:rounded-[24px] border border-white/10 flex flex-col shadow-2xl overflow-hidden"
      aria-label="Conflict Dossier Drawer"
    >
      {/* 顶部粘滞导航与导出控制栏 */}
      <div className="shrink-0 px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 bg-black/30">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onStepGlobalEvent('prev')}
            className="rounded-lg bg-white/[0.06] hover:bg-white/15 p-1.5 text-slate-200 transition"
            title={`${copy.drawer.prevEvent} (←)`}
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          </button>
          <button
            type="button"
            onClick={() => onStepGlobalEvent('next')}
            className="rounded-lg bg-white/[0.06] hover:bg-white/15 p-1.5 text-slate-200 transition"
            title={`${copy.drawer.nextEvent} (→)`}
          >
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </button>
          <span className="text-[11px] font-mono text-slate-400 ml-1">
            {selectedEvent.date}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {onInspectEvidenceForEvent && (
            <button
              type="button"
              onClick={() => onInspectEvidenceForEvent(selectedEvent)}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 px-2 py-1 text-[10px] text-sky-200 transition"
              title={shell.evidenceBadgeTitle}
            >
              <Camera className="h-3 w-3" />
              <span>{shell.evidenceFilterPhoto}</span>
            </button>
          )}
          {onOrbitEvent3D && (
            <button
              type="button"
              onClick={() => onOrbitEvent3D(selectedEvent)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-1 text-[10px] text-amber-200 transition"
              title={shell.orbit3dBtn}
            >
              <Orbit className="h-3 w-3" />
              <span>3D</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `lifeline-${selectedEvent.id}.csv`,
                exportEventsToCSV([selectedEvent], rawLang),
                'text/csv;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] hover:bg-white/15 px-2 py-1 text-[10px] text-slate-200 transition"
            title={copy.drawer.exportCsv}
          >
            <FileSpreadsheet className="h-3 w-3 text-emerald-400" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `lifeline-${selectedEvent.id}.json`,
                JSON.stringify(selectedEvent, null, 2),
                'application/json;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] hover:bg-white/15 px-2 py-1 text-[10px] text-slate-200 transition"
            title={copy.drawer.exportJson}
          >
            <FileJson className="h-3 w-3 text-sky-400" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/10 hover:bg-white/20 p-1.5 text-slate-200 transition"
            aria-label={copy.drawer.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 可滚动档案主体 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* 同省 / 同点位多记录切换器 */}
        {records.length > 1 && (
          <div className="rounded-xl bg-black/30 border border-white/10 p-2">
            <div className="text-[10px] text-slate-400 mb-1.5">
              {copy.drawer.recordsAtLocation} ({records.length})
            </div>
            <div className="flex flex-wrap gap-1">
              {records.map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => onSelectRecord(rec)}
                  className={`rounded-lg px-2 py-1 text-[10px] font-medium border transition ${
                    rec.id === selectedEvent.id
                      ? 'border-rose-400/60 bg-rose-500/25 text-white'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {rec.districtName[lang]} · {rec.casualties.civilianVerifiedMin.toLocaleString()}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 标题与坐标 + 可信度声明 */}
        <div>
          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
              style={{ backgroundColor: `${typeInfo.color}33`, border: `1px solid ${typeInfo.color}88` }}
            >
              {typeInfo[lang]}
            </span>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${credInfo.toneClass}`}>
              {credInfo[lang]}
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {selectedEvent.adm0Iso3} · {selectedEvent.adminRegionName}
            </span>
          </div>

          <h2 className="text-lg font-bold text-slate-50 leading-snug">
            {translatedTitle || pickText(selectedEvent.districtName, rawLang)}
          </h2>
          <p className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
            <MapPin className="h-3 w-3 text-rose-400 shrink-0" />
            <span>{pickText(selectedEvent.regionName, rawLang)}</span>
            <span className="font-mono text-slate-500">
              ({selectedEvent.lat.toFixed(3)}, {selectedEvent.lng.toFixed(3)})
            </span>
          </p>
          <p className="mt-2.5 text-xs text-slate-200 leading-relaxed">
            {translatedSummary || pickText(selectedEvent.summary, rawLang)}
          </p>

          {/* 当前战区实时现场照片与双语视频实证预览画廊 */}
          {theaterMedia.length > 0 && (
            <div className="mt-3 rounded-xl border border-sky-500/25 bg-sky-950/15 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[10.5px] font-semibold text-sky-200">
                <span className="flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5" />
                  <span>{shell.realMediaPreviewTitle}</span>
                </span>
                <span className="font-mono text-[10px] text-sky-300/80">{theaterMedia.length}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {theaterMedia.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectEvidenceItem?.(m)}
                    className="group relative lf-ctrl overflow-hidden border border-white/10 bg-black/50 text-left hover:border-sky-400/50 transition"
                  >
                    <img
                      src={m.microThumbUrl || m.thumbUrl}
                      alt={m.localizedTitle || m.titleZh}
                      className="h-20 w-full object-cover group-hover:scale-105 transition duration-300"
                    />
                    <div className="px-2 py-1 bg-black/80">
                      <div className="text-[9.5px] font-mono text-sky-300">
                        {m.mediaType === 'video' ? shell.evidenceFilterVideo : shell.evidenceFilterPhoto} · {m.capturedAt}
                      </div>
                      <div className="text-[10px] text-slate-100 truncate">
                        {m.localizedTitle || (lang === 'zh' ? m.titleZh : m.titleEn)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 核验口径与点击直达原始权威报告 */}
        <div className="rounded-xl border border-amber-400/25 bg-amber-950/20 p-3 space-y-2">
          <div className="flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <div className="text-[11px] font-semibold text-amber-200">{copy.drawer.verifiedMinLabel}</div>
              <p className="text-[10px] text-slate-300 leading-relaxed mt-0.5">{copy.drawer.verifiedMinNote}</p>
            </div>
          </div>

          {selectedEvent.sourceUrls && selectedEvent.sourceUrls.length > 0 && (
            <div className="pt-1.5 border-t border-white/10">
              <div className="text-[10px] text-slate-400 mb-1.5">{copy.drawer.primarySourcesTitle}</div>
              <div className="flex flex-wrap gap-1.5">
                {selectedEvent.sourceUrls.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/10 hover:bg-sky-500/20 px-2 py-1 text-[10px] text-sky-200 transition"
                  >
                    <span className="font-semibold">{src.label}</span>
                    <span className="text-slate-400 font-mono">({src.reportRef})</span>
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 多维伤亡数字 4 格矩阵 */}
        <div className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-rose-400" />
            <span>{copy.drawer.casualtiesHeading}</span>
          </h3>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-rose-950/30 border border-rose-500/30 p-2.5">
              <div className="text-[10px] text-rose-200/80">{copy.drawer.civilianLabel}</div>
              <div className="text-lg font-bold text-rose-300 font-mono tabular-nums mt-0.5">
                {selectedEvent.casualties.civilianVerifiedMin.toLocaleString()}+
              </div>
              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                {copy.drawer.childrenSub}: {selectedEvent.casualties.childrenEstimated.toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl bg-orange-950/25 border border-orange-500/25 p-2.5">
              <div className="text-[10px] text-orange-200/80">{copy.drawer.injuredLabel}</div>
              <div className="text-lg font-bold text-orange-300 font-mono tabular-nums mt-0.5">
                {selectedEvent.casualties.civilianInjuredMin.toLocaleString()}+
              </div>
              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                {copy.drawer.elderlySub}: {selectedEvent.casualties.elderlyEstimated.toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl bg-amber-950/25 border border-amber-500/25 p-2.5">
              <div className="text-[10px] text-amber-200/80">{copy.drawer.displacedLabel}</div>
              <div className="text-base font-bold text-amber-200 font-mono tabular-nums mt-0.5">
                {selectedEvent.casualties.displacedCount.toLocaleString()}
              </div>
              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                {copy.drawer.missingSub}: {selectedEvent.casualties.missingEstimated.toLocaleString()}
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
              <div className="text-[10px] text-slate-400">{copy.drawer.combatantLabel}</div>
              <div className="text-base font-semibold text-slate-200 font-mono tabular-nums mt-0.5">
                {selectedEvent.casualties.combatantVerifiedMin.toLocaleString()}
              </div>
              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                {copy.drawer.dailyCostBadge}: $
                {(selectedEvent.estimatedDailyCostUSD / 1_000_000).toFixed(1)}M /{' '}
                {lang === 'zh' ? '日' : 'd'}
              </div>
            </div>
          </div>
        </div>

        {/* 核验遇难构成真实比例仪表与教室尺度对照（去除重复粉圆点阵，仅呈真实统计分布） */}
        <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-slate-100">{copy.drawer.matrixTitle}</div>
              <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                ≈{' '}
                <span className="text-rose-300 font-bold">{classroomsCount.toLocaleString()}</span>{' '}
                {lang === 'zh' ? '间满员教室学生' : 'full classrooms'} (1:1 · {copy.drawer.matrixUnitPrefix} {dotUnit})
              </div>
            </div>
          </div>

          <div className="h-2.5 w-full rounded-full overflow-hidden bg-white/5 flex">
            <div
              className="h-full bg-rose-500"
              style={{ width: `${Math.max(4, Math.round((adultVerified / totalPopSeg) * 100))}%` }}
              title={`Adult: ${adultVerified.toLocaleString()}`}
            />
            <div
              className="h-full bg-pink-400"
              style={{ width: `${Math.max(2, Math.round((selectedEvent.casualties.childrenEstimated / totalPopSeg) * 100))}%` }}
              title={`Children: ${selectedEvent.casualties.childrenEstimated.toLocaleString()}`}
            />
            <div
              className="h-full bg-purple-400"
              style={{ width: `${Math.max(1, Math.round((selectedEvent.casualties.elderlyEstimated / totalPopSeg) * 100))}%` }}
              title={`Elderly: ${selectedEvent.casualties.elderlyEstimated.toLocaleString()}`}
            />
            <div
              className="h-full bg-slate-400"
              style={{ width: `${Math.max(1, Math.round((selectedEvent.casualties.missingEstimated / totalPopSeg) * 100))}%` }}
              title={`Missing: ${selectedEvent.casualties.missingEstimated.toLocaleString()}`}
            />
          </div>

          <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[10px] font-mono">
            <div className="flex items-center gap-1 text-rose-300">
              <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />
              <span>{adultVerified.toLocaleString()}</span>
            </div>
            <div className="flex items-center gap-1 text-pink-300">
              <span className="h-2 w-2 rounded-full bg-pink-400 shrink-0" />
              <span>{copy.drawer.childrenSub}: {selectedEvent.casualties.childrenEstimated.toLocaleString()}</span>
            </div>
            <div className="flex items-center gap-1 text-purple-300">
              <span className="h-2 w-2 rounded-full bg-purple-400 shrink-0" />
              <span>{copy.drawer.elderlySub}: {selectedEvent.casualties.elderlyEstimated.toLocaleString()}</span>
            </div>
            <div className="flex items-center gap-1 text-slate-300">
              <span className="h-2 w-2 rounded-full bg-slate-400 shrink-0" />
              <span>{copy.drawer.missingSub}: {selectedEvent.casualties.missingEstimated.toLocaleString()}</span>
            </div>
          </div>
        </div>

        {/* 真实卫星夜间灯光与电网供水断电核验对比仪表（彻底移除合成圆点假画面，仅保留真实遥测比率） */}
        <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-100">
              <Moon className="h-3.5 w-3.5 text-amber-300" />
              <span>{copy.drawer.nightlightTitle}</span>
            </div>
            <span className="font-mono text-xs font-bold text-rose-300">
              -{selectedEvent.nightLightDropPercent}%
            </span>
          </div>

          <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2.5">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-amber-200">{copy.drawer.nightlightPre}</span>
              <span className="text-slate-300">100%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
              <div className="h-full w-full bg-amber-300/80 rounded-full" />
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono pt-1">
              <span className="text-rose-200">{copy.drawer.nightlightPost}</span>
              <span className="text-rose-300 font-bold">{postLightRemaining}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all"
                style={{ width: `${postLightRemaining}%` }}
              />
            </div>
            <div className="text-[10px] text-slate-400 leading-snug pt-0.5">
              {pickText(
                {
                  zh: `依据 NASA/NOAA 卫星夜光辐照变化及 OCHA/IODA 基站离线估算，战前常规市政电网照明丧失约 ${selectedEvent.nightLightDropPercent}%。`,
                  en: `Estimated ${selectedEvent.nightLightDropPercent}% drop in civic illumination & grid power relative to pre-conflict NASA/IODA baseline.`,
                },
                rawLang,
              )}
            </div>
          </div>
        </div>

        {/* 地理同尺度城市叠加（支持一键在真实地图上画同心圆） */}
        <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-100">
              <Compass className="h-3.5 w-3.5 text-sky-400" />
              <span>{copy.drawer.scaleTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedCityId}
              onChange={(e) => setSelectedCityId(e.target.value)}
              className="flex-1 rounded-lg bg-slate-900 border border-white/15 px-2 py-1.5 text-[11px] text-slate-100"
            >
              {REFERENCE_CITIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name[lang]} ({c.coreRadiusKm} km)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleToggleOverlayButton}
              className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-semibold border transition ${
                scaleOverlayActive
                  ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                  : 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/15'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>{copy.drawer.scaleOverlayToggle}</span>
            </button>
          </div>

          <div className="flex items-center gap-4">
            <svg viewBox="0 0 120 120" className="h-24 w-24 shrink-0">
              {(() => {
                const maxR = Math.max(selectedEvent.impactRadiusKm, refCity.coreRadiusKm, 1);
                const impactPx = (selectedEvent.impactRadiusKm / maxR) * 48;
                const refPx = (refCity.coreRadiusKm / maxR) * 48;
                return (
                  <g transform="translate(60, 60)">
                    <circle
                      r={Math.max(4, impactPx)}
                      fill="rgba(225, 29, 72, 0.22)"
                      stroke="#FB7185"
                      strokeWidth="1.8"
                    />
                    <circle
                      r={Math.max(4, refPx)}
                      fill="none"
                      stroke="#38BDF8"
                      strokeDasharray="3 2"
                      strokeWidth="1.6"
                    />
                  </g>
                );
              })()}
            </svg>
            <div className="space-y-1 text-[11px]">
              <div className="text-rose-300 font-mono">
                ● {copy.drawer.scaleRadius}: {selectedEvent.impactRadiusKm} km
              </div>
              <div className="text-sky-300 font-mono">
                ◌ {copy.drawer.scaleRefCity}: {refCity.coreRadiusKm} km
              </div>
              <p className="text-[10px] text-slate-400">{copy.drawer.scaleNoGeo}</p>
            </div>
          </div>
        </div>

        {/* 生存物价晴雨表 + 30 天趋势箭头 */}
        <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-100">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
              <span>{copy.drawer.pricesTitle}</span>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                priceTrend === 'worsening'
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-500/35'
                  : priceTrend === 'easing'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/35'
                    : 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
              }`}
            >
              {priceTrend === 'worsening' ? (
                <TrendingUp className="h-3 w-3" />
              ) : priceTrend === 'easing' ? (
                <TrendingDown className="h-3 w-3" />
              ) : (
                <Minus className="h-3 w-3" />
              )}
              <span>
                {priceTrend === 'worsening'
                  ? copy.drawer.trendWorsening
                  : priceTrend === 'easing'
                    ? copy.drawer.trendEasing
                    : copy.drawer.trendStable}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-white/[0.04] p-2">
              <Droplets className="h-3.5 w-3.5 text-sky-400 mx-auto" />
              <div className="text-[10px] text-slate-400 mt-1">{copy.drawer.waterLabel}</div>
              <div className="font-mono text-sm font-bold text-sky-200 mt-0.5">
                {selectedEvent.essentialPrices.waterMultiplier.toFixed(1)}×
              </div>
            </div>
            <div className="rounded-lg bg-white/[0.04] p-2">
              <Wheat className="h-3.5 w-3.5 text-amber-400 mx-auto" />
              <div className="text-[10px] text-slate-400 mt-1">{copy.drawer.flourLabel}</div>
              <div className="font-mono text-sm font-bold text-amber-200 mt-0.5">
                {selectedEvent.essentialPrices.flourMultiplier.toFixed(1)}×
              </div>
            </div>
            <div className="rounded-lg bg-white/[0.04] p-2">
              <Pill className="h-3.5 w-3.5 text-rose-400 mx-auto" />
              <div className="text-[10px] text-slate-400 mt-1">{copy.drawer.medicineLabel}</div>
              <div className="font-mono text-sm font-bold text-rose-200 mt-0.5">
                {selectedEvent.essentialPrices.medicineShortageDays} {copy.drawer.daysUnit}
              </div>
            </div>
          </div>
        </div>

        {/* Haversine 最近核验援助站点距离测算 */}
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
            <HeartHandshake className="h-4 w-4 text-emerald-400" />
            <span>{copy.drawer.nearestAidTitle}</span>
          </div>

          <div className="space-y-2">
            {nearestAid.map(({ node, distanceKm, isWithinCoverage }) => {
              const corr = CORRIDOR_STATUS_LABELS[node.activeCorridorStatus];
              return (
                <div
                  key={node.id}
                  className="rounded-xl border border-white/10 bg-black/35 p-2.5 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-100">{node.name[lang]}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {node.orgType} · {node.region[lang]}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono">
                      <div className="text-xs font-bold text-emerald-300">
                        {Math.round(distanceKm).toLocaleString()} {copy.drawer.distanceKm}
                      </div>
                      <div
                        className={`text-[9px] ${
                          isWithinCoverage ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {isWithinCoverage ? copy.drawer.withinCoverage : copy.drawer.outOfCoverage}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] ${corr.cls}`}>
                      {copy.drawer.corridorStatus}: {corr[lang]}
                    </span>
                    <a
                      href={node.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-2.5 py-1 text-[10px] transition"
                    >
                      <span>{copy.drawer.visitAid}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};

import React, { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronUp, Flame, Pause, Play } from 'lucide-react';
import type { DailyTrendPoint, Language, TimeWindow } from '../types/schema';
import { UI_COPY } from '../i18n/translations';
import { SHELL_COPY } from '../i18n/multilingualPack';

interface TimelineSparklineDockProps {
  lang: Language;
  zenMode: boolean;
  trends: DailyTrendPoint[];
  timeWindow: TimeWindow;
  customDateRange: [string, string];
  playbackDayCursor: number | null;
  filteredCount: number;
  dailyCostUsd: number;
  isPlayingTimeline: boolean;
  evidenceViewportCount: number;
  onChangeTimeWindow: (w: TimeWindow) => void;
  onChangeCustomRange: (range: [string, string]) => void;
  onTogglePlayTimeline: () => void;
  onScrubToDayIndex: (dayIdx: number | null) => void;
}

export const TimelineSparklineDock: React.FC<TimelineSparklineDockProps> = ({
  lang,
  zenMode,
  trends,
  timeWindow,
  customDateRange,
  playbackDayCursor,
  filteredCount,
  dailyCostUsd: _dailyCostUsd,
  isPlayingTimeline,
  evidenceViewportCount,
  onChangeTimeWindow,
  onChangeCustomRange,
  onTogglePlayTimeline,
  onScrubToDayIndex,
}) => {
  const copy = UI_COPY[lang];
  const shell = SHELL_COPY[lang] ?? SHELL_COPY.en;
  const [collapsed, setCollapsed] = useState(false);
  const [chartMode, setChartMode] = useState<'cumulative' | 'daily'>('cumulative');

  const chartGeometry = useMemo(() => {
    if (trends.length === 0) return null;
    const width = 520;
    const height = 42;
    const values = trends.map((pt) =>
      chartMode === 'daily' ? pt.killedDaily : pt.killedCumulative,
    );
    const maxVal = Math.max(1, ...values);
    const minVal = chartMode === 'daily' ? 0 : Math.min(...values);
    const span = Math.max(1, maxVal - minVal);

    const pts = values.map((v, i) => {
      const x = (i / Math.max(1, values.length - 1)) * width;
      const y = height - ((v - minVal) / span) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const linePath = `M ${pts.join(' L ')}`;
    const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;

    return { width, height, linePath, areaPath };
  }, [trends, chartMode]);

  if (zenMode) return null;

  const maxIdx = Math.max(0, trends.length - 1);
  const displayIdx = playbackDayCursor !== null ? playbackDayCursor : maxIdx;
  const activePoint = trends[displayIdx] ?? (trends.length > 0 ? trends[maxIdx] : null);

  return (
    <div className="pointer-events-none shrink-0 w-full flex justify-center">
      <div className="pointer-events-auto lf-panel-outer px-3 sm:px-4 py-2 sm:py-2.5 w-full max-w-[860px] text-xs transition-all overflow-hidden">
        {/* 顶排：播放控制 + 过去到现在核心叙事 + 时间尺度 */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
            <button
              type="button"
              onClick={onTogglePlayTimeline}
              className={`lf-ctrl inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-[11px] font-semibold border transition shrink-0 ${
                isPlayingTimeline
                  ? 'border-amber-400/55 bg-amber-500/20 text-amber-100'
                  : 'border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/15'
              }`}
            >
              {isPlayingTimeline ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              <span>{isPlayingTimeline ? copy.timeline.pause : copy.timeline.play}</span>
            </button>

            <span className="text-[11px] font-semibold text-slate-200 hidden md:inline">
              {shell.timelineTitle}
            </span>

            {activePoint && (
              <span className="lf-ctrl bg-rose-950/50 border border-rose-500/30 px-2 sm:px-2.5 py-0.5 font-mono text-[10px] sm:text-[10.5px] text-rose-200 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                <Flame className="h-3 w-3 text-rose-400 shrink-0" />
                <span>
                  <span className="hidden sm:inline">{shell.timelineNarrativePrefix} </span>
                  {activePoint.date}: {activePoint.killedCumulative.toLocaleString()}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {playbackDayCursor !== null && (
              <button
                type="button"
                onClick={() => onScrubToDayIndex(null)}
                className="lf-ctrl border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[10px] text-amber-200 hover:bg-amber-500/25"
              >
                {shell.resetToToday}
              </button>
            )}

            <div className="flex items-center gap-0.5 lf-ctrl bg-black/40 border border-white/[0.07] p-0.5">
              {(
                [
                  ['7d', copy.timeline.w7d],
                  ['30d', copy.timeline.w30d],
                  ['1y', copy.timeline.w1y],
                  ['all', shell.timelineAll],
                  ['custom', copy.timeline.wCustom],
                ] as const
              ).map(([w, label]) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    onScrubToDayIndex(null);
                    onChangeTimeWindow(w);
                  }}
                  className={`rounded-lg px-1.5 sm:px-2 py-0.5 text-[9.5px] sm:text-[10px] font-medium transition ${
                    timeWindow === w && playbackDayCursor === null
                      ? 'bg-rose-500/85 text-white'
                      : 'text-slate-300 hover:text-white'
                  } ${w === 'custom' ? 'hidden sm:inline-flex' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="lf-ctrl bg-white/[0.06] hover:bg-white/15 p-1.5 text-slate-300 transition"
              aria-label="Toggle timeline"
            >
              {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* 主交互区：从过去到今天宽幅滑块 + 演变走势图 */}
        {!collapsed && trends.length > 0 && (
          <div className="mt-2 space-y-1.5">
            {timeWindow === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 text-[10px] lf-card-inner px-3 py-1.5">
                <label className="flex items-center gap-1.5 text-slate-300">
                  <span>{copy.timeline.startDate}:</span>
                  <input
                    type="date"
                    value={customDateRange[0]}
                    min={trends[0].date}
                    max={customDateRange[1]}
                    onChange={(e) => onChangeCustomRange([e.target.value, customDateRange[1]])}
                    className="lf-ctrl bg-slate-900 border border-white/15 px-2 py-0.5 font-mono text-[10px] text-slate-100"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-slate-300">
                  <span>{copy.timeline.endDate}:</span>
                  <input
                    type="date"
                    value={customDateRange[1]}
                    min={customDateRange[0]}
                    max={trends[maxIdx].date}
                    onChange={(e) => onChangeCustomRange([customDateRange[0], e.target.value])}
                    className="lf-ctrl bg-slate-900 border border-white/15 px-2 py-0.5 font-mono text-[10px] text-slate-100"
                  />
                </label>
              </div>
            )}

            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-1.5 shrink-0 w-[180px] text-[10px]">
                <BarChart3 className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                <div className="font-mono leading-tight">
                  <div className="text-slate-400">
                    {filteredCount} {copy.timeline.eventsCount} · {evidenceViewportCount} media
                  </div>
                  <button
                    type="button"
                    onClick={() => setChartMode((m) => (m === 'cumulative' ? 'daily' : 'cumulative'))}
                    className="text-rose-300 hover:underline font-semibold"
                  >
                    {chartMode === 'daily'
                      ? `+${activePoint?.killedDaily.toLocaleString() ?? 0} /d (${copy.timeline.dailyMode})`
                      : `${activePoint?.killedCumulative.toLocaleString() ?? 0} (${copy.timeline.cumMode})`}
                  </button>
                </div>
              </div>

              {/* 双态联动滑块 + SVG 波形 */}
              <div className="relative flex-1 space-y-1">
                {chartGeometry && (
                  <svg
                    viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                    preserveAspectRatio="none"
                    className="h-9 w-full overflow-visible pointer-events-none"
                  >
                    <defs>
                      <linearGradient id="lf-spark-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#E11D48" stopOpacity="0.44" />
                        <stop offset="100%" stopColor="#E11D48" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>
                    <path d={chartGeometry.areaPath} fill="url(#lf-spark-fill)" />
                    <path d={chartGeometry.linePath} fill="none" stroke="#FB7185" strokeWidth="1.5" />
                    <line
                      x1={(displayIdx / Math.max(1, trends.length - 1)) * chartGeometry.width}
                      y1={0}
                      x2={(displayIdx / Math.max(1, trends.length - 1)) * chartGeometry.width}
                      y2={chartGeometry.height}
                      stroke="rgba(248,250,252,0.85)"
                      strokeWidth="1.5"
                    />
                  </svg>
                )}

                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[9px] sm:text-[9.5px] text-slate-400 shrink-0 truncate max-w-[34%] sm:max-w-none">
                    <span className="hidden sm:inline">{shell.timelinePast} </span>({trends[0].date})
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={maxIdx}
                    value={displayIdx}
                    onChange={(e) => onScrubToDayIndex(Number(e.target.value))}
                    aria-label="Past to Present Chrono-Scrubber"
                    className="flex-1 min-w-0 accent-rose-500 h-1.5 bg-white/15 rounded-full cursor-pointer"
                  />
                  <span className="font-mono text-[9px] sm:text-[9.5px] text-emerald-300 shrink-0 truncate max-w-[34%] sm:max-w-none">
                    <span className="hidden sm:inline">{shell.timelinePresent} </span>({trends[maxIdx].date})
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  Check,
  Compass,
  Eye,
  Globe2,
  Languages,
  Layers,
  Map as MapIcon,
  Monitor,
  Moon,
  RotateCcw,
  Satellite,
  Shield,
  Sliders,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { AppSettings, Language, MapBaseTheme, MapCameraMode } from '../types/schema';
import { SHELL_COPY, SUPPORTED_LANGUAGES } from '../i18n/multilingualPack';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onReplayOnboarding: () => void;
  onOpenOfflinePacks: () => void;
  onClose: () => void;
}

type SettingsTab = 'mode' | 'language' | 'map' | 'privacy';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onUpdateSettings,
  onReplayOnboarding,
  onOpenOfflinePacks,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>('mode');
  if (!isOpen) return null;

  const copy = SHELL_COPY[settings.lang] ?? SHELL_COPY.en;

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'mode', label: copy.settingsTabMode, icon: Sliders },
    { id: 'language', label: copy.settingsTabLang, icon: Languages },
    { id: 'map', label: copy.settingsTabMap, icon: MapIcon },
    { id: 'privacy', label: copy.settingsTabPrivacy, icon: Shield },
  ];

  const themeCards: Array<{
    id: MapBaseTheme;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    previewClass: string;
  }> = [
    {
      id: 'dark_apple',
      label: copy.themeDarkApple,
      desc: copy.themeDarkDesc,
      icon: Moon,
      previewClass: 'bg-[#08101E] border-slate-500/30 text-slate-100',
    },
    {
      id: 'day_apple',
      label: copy.themeDayApple,
      desc: copy.themeDayDesc,
      icon: Sun,
      previewClass: 'bg-[#EAE6DC] border-amber-500/40 text-slate-900',
    },
    {
      id: 'satellite_hybrid',
      label: copy.themeSatHybrid,
      desc: copy.themeSatDesc,
      icon: Satellite,
      previewClass: 'bg-emerald-950 border-emerald-500/35 text-emerald-100',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.settingsTitle}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-md"
    >
      <div className="lf-panel-outer w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden text-xs">
        {/* 顶栏 */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 lf-ctrl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
              <Sliders className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-100">{copy.settingsTitle}</h2>
              <p className="text-[11px] text-slate-400">{copy.brandSub}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="lf-ctrl p-2 bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 transition"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 一级分类导航 */}
        <div className="px-5 pt-3 pb-2 border-b border-white/[0.07] flex flex-wrap gap-1.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`lf-ctrl px-3.5 py-2 inline-flex items-center gap-1.5 text-xs font-medium border transition ${
                  active
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* 内容区 */}
        <div className="p-5 overflow-y-auto space-y-4">
          {tab === 'mode' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ appMode: 'lite' })}
                  className={`lf-card-inner p-4 text-left space-y-2 border transition ${
                    settings.appMode === 'lite'
                      ? 'border-emerald-400/60 bg-emerald-950/30'
                      : 'border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-100">
                      <Sparkles className="h-4 w-4 text-emerald-300" />
                      {copy.modeLite}
                    </span>
                    {settings.appMode === 'lite' && (
                      <span className="h-5 w-5 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-slate-300 leading-relaxed">{copy.modeLiteDesc}</p>
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateSettings({ appMode: 'pro' })}
                  className={`lf-card-inner p-4 text-left space-y-2 border transition ${
                    settings.appMode === 'pro'
                      ? 'border-sky-400/60 bg-sky-950/30'
                      : 'border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-100">
                      <Layers className="h-4 w-4 text-sky-300" />
                      {copy.modePro}
                    </span>
                    {settings.appMode === 'pro' && (
                      <span className="h-5 w-5 rounded-full bg-sky-400 text-slate-950 flex items-center justify-center">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-slate-300 leading-relaxed">{copy.modeProDesc}</p>
                </button>
              </div>

              <div className="lf-card-inner p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-100">{copy.alwaysShowEvidenceLabel}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{copy.alwaysShowEvidenceDesc}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ alwaysShowEvidence: !settings.alwaysShowEvidence })}
                  className={`lf-ctrl px-3.5 py-1.5 text-xs font-semibold border transition shrink-0 ${
                    settings.alwaysShowEvidence
                      ? 'bg-sky-500 text-slate-950 border-sky-400'
                      : 'bg-white/5 text-slate-300 border-white/15'
                  }`}
                >
                  {settings.alwaysShowEvidence ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          )}

          {tab === 'language' && (
            <div className="space-y-4">
              <div className="lf-card-inner p-3.5 text-[11.5px] text-slate-300 leading-relaxed flex items-start gap-2.5">
                <Globe2 className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
                <span>{copy.langNotice}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {SUPPORTED_LANGUAGES.map((item) => {
                  const active = settings.lang === item.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => onUpdateSettings({ lang: item.code as Language })}
                      className={`lf-card-inner p-3.5 text-left border transition flex items-center justify-between ${
                        active
                          ? 'border-emerald-400/65 bg-emerald-950/35'
                          : 'border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div>
                        <div className="text-xs sm:text-sm font-bold text-slate-100">{item.nativeLabel}</div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">
                          {item.englishLabel} {item.rtl ? '· RTL' : ''}
                        </div>
                      </div>
                      {active && <Check className="h-4 w-4 text-emerald-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'map' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {themeCards.map((tc) => {
                  const Icon = tc.icon;
                  const active = settings.baseTheme === tc.id;
                  return (
                    <button
                      key={tc.id}
                      type="button"
                      onClick={() => onUpdateSettings({ baseTheme: tc.id })}
                      className={`lf-card-inner p-3.5 text-left space-y-2 border transition ${
                        active ? 'border-sky-400/70 ring-1 ring-sky-400/35' : 'border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className={`lf-ctrl h-14 px-3 flex items-center justify-between border ${tc.previewClass}`}>
                        <Icon className="h-5 w-5" />
                        {active && <Check className="h-4 w-4" />}
                      </div>
                      <div className="text-xs font-bold text-slate-100">{tc.label}</div>
                      <p className="text-[10.5px] text-slate-400 leading-relaxed">{tc.desc}</p>
                    </button>
                  );
                })}
              </div>

              <div className="lf-card-inner p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Compass className="h-4 w-4 text-sky-300" />
                  <span>{copy.settingsTabMap} / Camera</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['globe_3d', copy.cameraGlobeOpt],
                      ['street_3d', copy.cameraStreetOpt],
                      ['flat_2d', copy.cameraFlatOpt],
                    ] as Array<[MapCameraMode, string]>
                  ).map(([mode, lbl]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onUpdateSettings({ cameraMode: mode })}
                      className={`lf-ctrl py-2 px-3 text-xs font-medium border transition ${
                        settings.cameraMode === mode
                          ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="lf-card-inner p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                    <Monitor className="h-3.5 w-3.5 text-amber-300" />
                    {copy.lowPowerLabel}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{copy.lowPowerDesc}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ lowPowerMode: !settings.lowPowerMode })}
                  className={`lf-ctrl px-3.5 py-1.5 text-xs font-semibold border transition ${
                    settings.lowPowerMode
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-white/5 text-slate-300 border-white/15'
                  }`}
                >
                  {settings.lowPowerMode ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          )}

          {tab === 'privacy' && (
            <div className="space-y-3">
              <div className="lf-card-inner p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                    <Eye className="h-4 w-4 text-rose-300" />
                    {copy.graphicGuardLabel}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{copy.graphicGuardDesc}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ graphicGuardDefault: !settings.graphicGuardDefault })}
                  className={`lf-ctrl px-3.5 py-1.5 text-xs font-semibold border transition ${
                    settings.graphicGuardDefault
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                      : 'bg-white/5 text-slate-300 border-white/15'
                  }`}
                >
                  {settings.graphicGuardDefault ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="lf-card-inner p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-100">{copy.offlinePacksTitle}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{copy.offlinePacksDesc}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOfflinePacks();
                  }}
                  className="lf-ctrl px-3.5 py-2 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-semibold transition"
                >
                  {copy.offlinePacksOpenBtn}
                </button>
              </div>

              <div className="lf-card-inner p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-100">{copy.onboardingReplay}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{copy.onboardingReplayDesc}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReplayOnboarding();
                  }}
                  className="lf-ctrl px-3.5 py-2 bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 font-medium inline-flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{copy.onboardingReplay}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

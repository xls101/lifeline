import React, { useState } from 'react';
import { ArrowRight, Camera, Check, Compass, ShieldAlert, Sparkles, X } from 'lucide-react';
import type { Language } from '../types/schema';
import { SHELL_COPY } from '../i18n/multilingualPack';

interface OnboardingTourProps {
  lang: Language;
  isOpen: boolean;
  onTryStep?: (stepIdx: number) => void;
  onComplete: () => void;
}

const STEP_ICONS = [Sparkles, Camera, Compass];

export const OnboardingTour: React.FC<OnboardingTourProps> = ({ lang, isOpen, onTryStep, onComplete }) => {
  const [stepIdx, setStepIdx] = useState(0);
  if (!isOpen) return null;

  const copy = SHELL_COPY[lang] ?? SHELL_COPY.en;
  const steps = copy.onboardingSteps;
  const current = steps[stepIdx] ?? steps[0];
  const Icon = STEP_ICONS[stepIdx] ?? ShieldAlert;
  const isLast = stepIdx >= steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={current.title}
      className="fixed inset-x-0 bottom-32 sm:bottom-36 z-40 flex justify-center px-3 pointer-events-none"
    >
      <div className="pointer-events-auto lf-panel-outer w-full max-w-xl p-5 space-y-4 border border-emerald-500/25">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 lf-ctrl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center text-emerald-300 shrink-0">
              <Icon className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-300">
                {copy.brandTitle} · {stepIdx + 1} / {steps.length}
              </div>
              <h3 className="text-sm sm:text-base font-bold text-slate-100 mt-0.5">{current.title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onComplete}
            className="lf-ctrl p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/10 transition"
            aria-label="Skip tour"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">{current.desc}</p>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              {steps.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === stepIdx ? 'w-6 bg-emerald-400' : 'w-2 bg-slate-600'
                  }`}
                />
              ))}
            </div>
            {onTryStep && (
              <button
                type="button"
                onClick={() => onTryStep(stepIdx)}
                className="lf-ctrl px-2.5 py-1 border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 text-[11px] font-semibold text-sky-200 transition"
              >
                {copy.onboardingTryBtn}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onComplete}
              className="lf-ctrl px-3 py-1.5 text-xs text-slate-300 hover:text-white transition"
            >
              {copy.onboardingSkip}
            </button>
            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  setStepIdx(0);
                  onComplete();
                } else {
                  setStepIdx((s) => s + 1);
                }
              }}
              className="lf-ctrl px-4 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <span>{isLast ? copy.onboardingDone : copy.onboardingNext}</span>
              {isLast ? <Check className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

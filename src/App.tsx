import React, { Suspense, useEffect, useState } from 'react';
import type { AppSettings } from './types/schema';
import {
  applyDocumentLanguageAttributes,
  loadAppSettings,
  saveAppSettings,
} from './utils/settingsStore';
import { PanicScreen } from './components/PanicScreen';
import { SosChannel } from './components/SosChannel';

const LazyMainObservatory = React.lazy(() =>
  import('./components/MainObservatory').then((m) => ({ default: m.MainObservatory })),
);

function isSosHash(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hash.toLowerCase().startsWith('#/sos');
}

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadAppSettings());
  const [isSosRoute, setIsSosRoute] = useState<boolean>(isSosHash);
  const [isPanicMode, setIsPanicMode] = useState<boolean>(false);

  useEffect(() => {
    applyDocumentLanguageAttributes(settings.lang);
  }, [settings.lang]);

  useEffect(() => {
    const onHashChange = () => setIsSosRoute(isSosHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // 伪装屏状态下按 Esc 立即无痕恢复观测站
      if (isPanicMode) {
        setIsPanicMode(false);
        return;
      }
      // 紧急强切：Shift + Esc 无条件秒进伪装屏；普通 Esc 优先关闭当前打开的弹窗/抽屉，再进入伪装屏
      const hasOpenOverlay = Boolean(
        document.querySelector(
          '[role="dialog"][aria-modal="true"], aside[aria-label="Conflict Dossier Drawer"], [data-lf-popover="true"]',
        ),
      );
      if (!e.shiftKey && hasOpenOverlay) {
        window.dispatchEvent(new CustomEvent('lifeline:close-top-ui'));
        return;
      }
      setIsPanicMode(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPanicMode]);

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveAppSettings(next);
      return next;
    });
  };

  const toggleLangQuick = () => {
    updateSettings({ lang: settings.lang === 'zh' ? 'en' : 'zh' });
  };

  const navigateToSos = () => {
    window.location.hash = '#/sos';
    setIsSosRoute(true);
  };

  const navigateToHome = () => {
    window.location.hash = '#/';
    setIsSosRoute(false);
  };

  if (isSosRoute && !isPanicMode) {
    return (
      <SosChannel lang={settings.lang} onToggleLang={toggleLangQuick} onExitSos={navigateToHome} />
    );
  }

  return (
    <>
      <div
        className={isPanicMode ? 'fixed inset-0 invisible pointer-events-none' : 'contents'}
        aria-hidden={isPanicMode}
      >
        <Suspense
          fallback={
            <div className="w-screen h-screen bg-[#07090E] text-slate-300 flex flex-col items-center justify-center gap-2 text-xs">
              <div className="w-6 h-6 rounded-full border-2 border-emerald-400/30 border-t-emerald-400 animate-spin" />
              <span>
                {settings.lang === 'zh'
                  ? '正在进入 生命线 · Lifeline 全球见证与生存地图…'
                  : 'Loading Lifeline Global Witness & Survival Map…'}
              </span>
            </div>
          }
        >
          <LazyMainObservatory
            settings={settings}
            onUpdateSettings={updateSettings}
            onTriggerPanic={() => setIsPanicMode(true)}
            onOpenSos={navigateToSos}
          />
        </Suspense>
      </div>

      {isPanicMode && (
        <div className="fixed inset-0 z-[120] overflow-y-auto bg-[#f8fafc]">
          <PanicScreen lang={settings.lang} onRestore={() => setIsPanicMode(false)} />
        </div>
      )}
    </>
  );
}

export default App;

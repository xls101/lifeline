import type { AppSettings, Language } from '../types/schema';

const SETTINGS_STORAGE_KEY = 'lifeline_settings_v5';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  appMode: 'pro',
  lang: 'zh',
  baseTheme: 'dark_apple',
  cameraMode: typeof window !== 'undefined' && window.innerWidth < 768 ? 'flat_2d' : 'globe_3d',
  alwaysShowEvidence: true,
  graphicGuardDefault: true,
  highContrastRoute: true,
  lowPowerMode: false,
  onboardingDone: false,
};

export function loadAppSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_APP_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      // 迁移旧版默认主题名称至新版 Apple 风格三态
      baseTheme:
        parsed.baseTheme === ('dark_vector' as unknown)
          ? 'dark_apple'
          : parsed.baseTheme === ('detailed_street' as unknown)
            ? 'day_apple'
            : parsed.baseTheme || DEFAULT_APP_SETTINGS.baseTheme,
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function saveAppSettings(next: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 隐私模式静默忽略
  }
}

export function applyDocumentLanguageAttributes(lang: Language): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

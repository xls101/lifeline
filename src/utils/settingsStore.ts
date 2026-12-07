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

const VALID_LANGUAGES: ReadonlySet<Language> = new Set([
  'zh',
  'zh-TW',
  'en',
  'ar',
  'uk',
  'ru',
  'fr',
  'es',
  'my',
]);

/** 解析 URL ?lang= 参数或首次访问时的浏览器首选语言，便于海外 GitHub 访客无缝首屏体验 */
function parseQueryLanguage(): Language | null {
  if (typeof window === 'undefined') return null;
  try {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q && VALID_LANGUAGES.has(q as Language)) return q as Language;
  } catch {
    // 忽略异常查询串
  }
  return null;
}

function detectBrowserLanguage(): Language {
  if (typeof navigator === 'undefined') return 'en';
  const raw = (navigator.language || '').toLowerCase();
  if (raw.startsWith('zh-tw') || raw.startsWith('zh-hk') || raw.startsWith('zh-mo') || raw.includes('hant')) {
    return 'zh-TW';
  }
  if (raw.startsWith('zh')) return 'zh';
  for (const code of ['ar', 'uk', 'ru', 'fr', 'es', 'my'] as const) {
    if (raw.startsWith(code)) return code;
  }
  return 'en';
}

export function loadAppSettings(): AppSettings {
  const queryLang = parseQueryLanguage();
  if (typeof window === 'undefined') return DEFAULT_APP_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_APP_SETTINGS,
        lang: queryLang ?? detectBrowserLanguage(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      lang: queryLang ?? parsed.lang ?? detectBrowserLanguage(),
      // 迁移旧版默认主题名称至新版 Apple 风格三态
      baseTheme:
        parsed.baseTheme === ('dark_vector' as unknown)
          ? 'dark_apple'
          : parsed.baseTheme === ('detailed_street' as unknown)
            ? 'day_apple'
            : parsed.baseTheme || DEFAULT_APP_SETTINGS.baseTheme,
    };
  } catch {
    return {
      ...DEFAULT_APP_SETTINGS,
      lang: queryLang ?? detectBrowserLanguage(),
    };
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

import i18n, { type BackendModule, type ResourceKey } from 'i18next';
import { initReactI18next } from 'react-i18next';
import jaTranslation from './locales/ja/translation.json';

export const defaultLocale = 'ja';
export const locales = ['ja', 'en'] as const;
export type Locale = typeof locales[number];

// Only the default (and fallback) language is bundled with the entry. Other languages
// are separate chunks fetched when first used, so every page stops shipping both (#2009).
const lazyTranslations: Partial<Record<string, () => Promise<{ default: ResourceKey }>>> = {
  en: () => import('./locales/en/translation.json'),
};

const lazyLocaleBackend: BackendModule = {
  type: 'backend',
  init() {},
  read(language, _namespace, callback) {
    const load = lazyTranslations[language];
    if (!load) {
      callback(null, {});
      return;
    }
    load().then(module => callback(null, module.default), (error: unknown) => callback(error as Error, null));
  },
};

// Prerendered English pages must hydrate with the language they were rendered in.
const initialLocale: Locale = typeof location !== 'undefined' && /^\/en(\/|$)/.test(location.pathname) ? 'en' : defaultLocale;

/** Settles once the initial language is usable; the browser entry waits for it before hydrating. */
export const i18nReady: Promise<unknown> = i18n.use(lazyLocaleBackend).use(initReactI18next).init({
  resources: {
    ja: { translation: jaTranslation },
  },
  // Bundled Japanese is used as is; only missing languages go through the backend.
  partialBundledLanguages: true,
  lng: initialLocale,
  fallbackLng: defaultLocale,
  returnEmptyString: true,
  interpolation: { escapeValue: false },
}).catch((error: unknown) => { console.error('Failed to initialize translations', error); });

export default i18n;

import { createInstance } from 'i18next';
import ja from '../i18n/locales/ja/translation.json';
import en from '../i18n/locales/en/translation.json';

/** No React provider or mutable language singleton crosses the request boundary. */
export async function serverTranslations(locale: 'ja' | 'en') {
  const instance = createInstance();
  await instance.init({ lng: locale, fallbackLng: 'ja', resources: { ja: { translation: ja }, en: { translation: en } },
    initAsync: false, interpolation: { escapeValue: false } });
  return instance.t.bind(instance);
}

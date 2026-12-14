import en from '@/i18n/locales/en/translation.json';
import ja from '@/i18n/locales/ja/translation.json';

function flatten(node: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(node).flatMap(([key, value]) =>
    value && typeof value === 'object' ? flatten(value as Record<string, unknown>, `${prefix}${key}.`) : [`${prefix}${key}`]);
}

// Each test imports a fresh module so the initial language is decided by the URL.
async function loadConfig(pathname: string) {
  vi.resetModules();
  window.history.replaceState(null, '', pathname);
  return import('@/i18n/config');
}

describe('lazy translation loading', () => {
  afterEach(() => { window.history.replaceState(null, '', '/'); });

  it('has Japanese at once and loads English only when switching to it', async () => {
    const { default: i18n, i18nReady } = await loadConfig('/');
    await i18nReady;
    expect(i18n.hasResourceBundle('ja', 'translation')).toBe(true);
    expect(i18n.hasResourceBundle('en', 'translation')).toBe(false);

    await i18n.changeLanguage('en');
    expect(i18n.hasResourceBundle('en', 'translation')).toBe(true);
    expect(i18n.t('common.actions.cancel')).toBe(en.common.actions.cancel);

    await i18n.changeLanguage('ja');
    expect(i18n.t('common.actions.cancel')).toBe(ja.common.actions.cancel);
  });

  it('settles i18nReady only after an English page has its language', async () => {
    const { default: i18n, i18nReady } = await loadConfig('/en/pricing');
    expect(i18n.hasResourceBundle('en', 'translation')).toBe(false);
    await i18nReady;
    expect(i18n.language).toBe('en');
    expect(i18n.t('common.actions.cancel')).toBe(en.common.actions.cancel);
  });

  it('falls back to Japanese for a language that is not supported', async () => {
    const { default: i18n, i18nReady } = await loadConfig('/');
    await i18nReady;
    await i18n.changeLanguage('fr');
    expect(i18n.t('common.actions.cancel')).toBe(ja.common.actions.cancel);
  });

  // Missing English keys fall back to Japanese text on English pages, so a gap would go unnoticed.
  it('keeps English complete relative to Japanese', () => {
    const english = new Set(flatten(en));
    const plural = /_(zero|one|two|few|many|other)$/;
    const missing = flatten(ja).filter(key => !english.has(key) && ![...english].some(k => k.replace(plural, '') === key.replace(plural, '')));
    expect(missing).toEqual([]);
  });
});

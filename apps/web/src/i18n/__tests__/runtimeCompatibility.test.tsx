import { act, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider, useTranslation } from 'react-i18next';
import configured, { i18nReady } from '@/i18n/config';

vi.unmock('react-i18next');

describe('translation runtime compatibility', () => {
  it('updates rendered Japanese and English through the real React integration', async () => {
    // The configured instance (with its on-demand English backend), not a copy of its options.
    const instance = configured.cloneInstance({ lng: 'ja' });
    await instance.changeLanguage('ja');
    function Label() {
      const { t } = useTranslation();
      return <button>{t('common.actions.cancel')}</button>;
    }
    render(<I18nextProvider i18n={instance}><Label /></I18nextProvider>);
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeInTheDocument();
    await act(async () => { await instance.changeLanguage('en'); });
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    await act(async () => { await instance.changeLanguage('ja'); });
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeInTheDocument();
  });

  it('bundles only Japanese and fetches English when it is first used', async () => {
    await i18nReady;
    expect(configured.hasResourceBundle('ja', 'translation')).toBe(true);
    const instance = configured.cloneInstance({ lng: 'ja' });
    await instance.changeLanguage('en');
    expect(instance.hasResourceBundle('en', 'translation')).toBe(true);
    expect(instance.t('common.actions.cancel')).toBe('Cancel');
  });

  it('preserves explicit empty translations, Japanese fallback and text interpolation', async () => {
    const instance = createInstance();
    await instance.init({ ...configured.options, lng: 'en', resources: {
      ja: { translation: { missingInEnglish: '日本語', empty: '表示しない', greeting: '{{name}}' } },
      en: { translation: { empty: '', greeting: '{{name}}' } },
    } });
    expect(instance.t('missingInEnglish')).toBe('日本語');
    expect(instance.t('empty')).toBe('');
    render(<span>{instance.t('greeting', { name: '<img src=x> A&B/テスト' })}</span>);
    expect(screen.getByText('<img src=x> A&B/テスト')).toBeInTheDocument();
    // eslint-disable-next-line no-restricted-syntax -- security check: interpolated text must not inject an <img>
    expect(document.querySelector('img')).toBeNull();
  });
});

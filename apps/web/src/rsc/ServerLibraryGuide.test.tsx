import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ServerLibraryGuide } from './ServerLibraryGuide';
import { serverTranslations } from '../server/translations.server';

const state = vi.hoisted<{ locale: 'ja' | 'en' }>(() => ({ locale: 'ja' }));
vi.mock('../server/request-scope.server', () => ({ requestScope: () => ({ locale: state.locale, request: new Request('https://web.example.test/videos?tags=3&source=guide') }) }));
vi.mock('../server/library-guide.server', () => ({ libraryGuideData: vi.fn(async () => { throw new Response('private upstream detail', { status: 503 }); }) }));
afterEach(() => { state.locale = 'ja'; });

describe('server library guide recovery', () => {
  it.each(['ja', 'en'] as const)('localizes failure semantics and preserves the retry URL in %s', async locale => {
    state.locale = locale;
    const t = await serverTranslations(locale);
    const html = renderToStaticMarkup(await ServerLibraryGuide({ userId: 'member' }));
    const document = new DOMParser().parseFromString(html, 'text/html');
    const alert = document.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(t('common.messages.connectionFailed'));
    expect(alert?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(t('common.notificationTypes.error'));
    const retry = document.querySelector('a');
    expect(retry?.textContent).toBe(t('settings.retry'));
    expect(retry?.getAttribute('href')).toBe(`${locale === 'en' ? '/en' : ''}/videos?tags=3&source=guide`);
    expect(html).not.toContain('private upstream detail');
  });
});

import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { ServerVideoRows } from './ServerVideoRows';
import { MenuList } from '../components/ui/menu-list';
import { createRequestScope, withRequestScope } from '../server/request-scope.server';
import { serverTranslations } from '../server/translations.server';
import { fixtureVideo } from '../../scripts/performance-fixtures.mjs';
vi.unmock('react-router');

describe('server video rows', () => {
  it.each(['/api/videos/7/file', 'https://storage.example.test/video.webm', ''])('renders authorized metadata and browse card presentation without media requests: %s', async file => {
    const fetchApi = vi.fn();
    const scope = createRequestScope(new Request('https://web.example.test/en/videos'), { apiOrigin: 'https://api.example.test', fetchApi, release: 'test', environment: 'test' });
    const t = await serverTranslations('en');
    const video = { ...fixtureVideo, file, title: 'Lecture seven', tags: [{ id: 2, name: 'Research', color: 'green' }], description: 'private-extra-description', transcript: 'private-extra-transcript' };
    const html = withRequestScope(scope, () => renderToStaticMarkup(<MemoryRouter><MenuList><ServerVideoRows videos={[video]} locale="en" t={t} /></MenuList></MemoryRouter>));
    const document = new DOMParser().parseFromString(html, 'text/html');
    expect(document.querySelector('a')?.getAttribute('href')).toBe('/en/videos/7');
    expect(document.querySelector('[data-browse-card][data-video-card]')).toBeTruthy();
    expect(document.querySelector('time')?.getAttribute('datetime')).toBe(video.uploaded_at);
    expect(document.body.textContent).toContain('Research');
    expect(document.body.textContent).toContain('Completed');
    expect(document.querySelector('video')).toBeNull();
    expect(html).not.toMatch(/private-extra-description|private-extra-transcript/);
    expect(fetchApi).not.toHaveBeenCalled();
  });
  it('keeps all repeated badges visible and keys cached presentation by display data', async () => {
    const scope = createRequestScope(new Request('https://web.example.test/en/videos'), { apiOrigin: 'https://api.example.test', fetchApi: vi.fn(), release: 'test', environment: 'test' });
    const t = await serverTranslations('en');
    const tags = [{ id: 2, name: 'Research', color: 'green' }];
    const videos = [{ ...fixtureVideo, id: 7, tags }, { ...fixtureVideo, id: 8, tags }, { ...fixtureVideo, id: 9, tags: [{ id: 2, name: 'Renamed', color: 'red' }] }];
    const html = withRequestScope(scope, () => renderToStaticMarkup(<MemoryRouter><MenuList><ServerVideoRows videos={videos} locale="en" t={t} /></MenuList></MemoryRouter>));
    const document = new DOMParser().parseFromString(html, 'text/html');
    const cards = [...document.querySelectorAll('[data-browse-card]')];
    expect(cards).toHaveLength(3);
    expect(cards.every(card => card.querySelector('[data-variant="filled-1"]')?.textContent === 'Completed')).toBe(true);
    expect(cards.slice(0, 2).every(card => card.querySelector('[data-color="green"][data-variant="outlined"]')?.textContent === 'Research')).toBe(true);
    expect(cards[2].querySelector('[data-color="red"]')?.textContent).toBe('Renamed');
  });
  it('summarizes many tags while preserving the video destination', async () => {
    const scope = createRequestScope(new Request('https://web.example.test/en/videos'), { apiOrigin: 'https://api.example.test', fetchApi: vi.fn(), release: 'test', environment: 'test' });
    const t = await serverTranslations('en');
    const tags = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `Subject ${i + 1}`, color: 'blue' }));
    const html = withRequestScope(scope, () => renderToStaticMarkup(<MemoryRouter><ServerVideoRows videos={[{ ...fixtureVideo, tags }]} locale="en" t={t} /></MemoryRouter>));
    const document = new DOMParser().parseFromString(html, 'text/html');
    expect(document.querySelectorAll('[data-variant="outlined"]')).toHaveLength(2);
    expect(document.body.textContent).toContain('4 more (open video details)');
    expect(document.querySelector('a')?.getAttribute('href')).toBe('/en/videos/7');
    expect(document.querySelector('a button')).toBeNull();
  });

  it('does not reuse a status label across different locale renders', async () => {
    for (const locale of ['en', 'ja'] as const) {
      const scope = createRequestScope(new Request(`https://web.example.test/${locale === 'en' ? 'en/' : ''}videos`), { apiOrigin: 'https://api.example.test', fetchApi: vi.fn(), release: 'test', environment: 'test' });
      const t = await serverTranslations(locale);
      const html = withRequestScope(scope, () => renderToStaticMarkup(<MemoryRouter><ServerVideoRows videos={[fixtureVideo]} locale={locale} t={t} /></MemoryRouter>));
      const document = new DOMParser().parseFromString(html, 'text/html');
      expect(document.querySelector('[data-variant="filled-1"]')?.textContent).toBe(t('common.status.completed'));
    }
  });

});

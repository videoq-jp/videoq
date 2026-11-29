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
  it.each(['/api/videos/7/file', 'https://storage.example.test/video.webm', ''])('renders authorized metadata and original card presentation without media requests: %s', async file => {
    const fetchApi = vi.fn();
    const scope = createRequestScope(new Request('https://web.example.test/en/videos'), { apiOrigin: 'https://api.example.test', fetchApi, release: 'test', environment: 'test' });
    const t = await serverTranslations('en');
    const video = { ...fixtureVideo, file, title: 'Lecture seven', tags: [{ id: 2, name: 'Research', color: 'green' }], description: 'private-extra-description', transcript: 'private-extra-transcript' };
    const html = withRequestScope(scope, () => renderToStaticMarkup(<MemoryRouter><MenuList><ServerVideoRows videos={[video]} locale="en" t={t} /></MenuList></MemoryRouter>));
    const document = new DOMParser().parseFromString(html, 'text/html');
    expect(document.querySelector('a')?.getAttribute('href')).toBe('/en/videos/7');
    expect(document.querySelector('[data-video-card]')).toBeTruthy();
    expect(document.querySelector('time')?.getAttribute('datetime')).toBe(video.uploaded_at);
    expect(document.body.textContent).toContain('Research');
    expect(document.body.textContent).toContain('Completed');
    expect(document.querySelector('video')).toBeNull();
    expect(html).not.toMatch(/private-extra-description|private-extra-transcript/);
    expect(fetchApi).not.toHaveBeenCalled();
  });
});

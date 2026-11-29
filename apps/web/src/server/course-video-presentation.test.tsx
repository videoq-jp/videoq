import { renderToStaticMarkup } from 'react-dom/server';
import type { VideoInCourse } from '@videoq/trpc';
import type { TFunction } from 'i18next';
import { describe, expect, it, vi } from 'vitest';
import { createRequestScope, withRequestScope } from './request-scope.server';
import { courseVideoPresentation } from './course-video-presentation.server';
vi.mock('../lib/apiConfig', () => ({ API_URL: '/api' }));
const t = ((key: string) => key) as TFunction;
const video: VideoInCourse = { id: 7, order: 0, title: 'Selected video', description: 'Video description', uploaded_at: '2026-01-01', status: 'completed', source_type: 'uploaded', file: 'uploads/video.mp4', source_url: 'https://private-provider.test/internal' };
function prepare(selected: VideoInCourse | null = video, courseDescription = 'Course description', youtubeEnabled = true) {
  const scope = createRequestScope(new Request('https://web.test/en/videos/courses/42'), { apiOrigin: 'https://api.test', fetchApi: vi.fn(), release: 'test', environment: 'test' });
  return withRequestScope(scope, () => courseVideoPresentation(selected, courseDescription, t, { youtubeEnabled }));
}
describe('selected course video Server presentation', () => {
  it('prepares the original native file player without a client record or event handlers', () => {
    const view = prepare();
    expect(view.kind).toBe('file'); expect(view.playback).toEqual({ id: 7, source_type: 'uploaded' });
    expect(view.media.type).toBe('video');
    expect(view.media.props).toMatchObject({ src: 'https://web.test/api/uploads/video.mp4', controls: true, className: 'w-full h-full object-contain' });
    expect(Object.values(view.media.props).some(value => typeof value === 'function')).toBe(false);
    expect(JSON.stringify(view)).not.toContain('private-provider');
    expect(renderToStaticMarkup(view.heading)).toContain('title="Selected video">Selected video</h2>');
    const overview = renderToStaticMarkup(view.overview);
    expect(overview).toContain('Video description'); expect(overview).toContain('Course description');
  });
  it.each(['/media/video.mp4', 'https://cdn.test/video.mp4?signature=private'])('preserves the existing media URL contract for %s', file => {
    expect(prepare({ ...video, file }).media.props.src).toBe(file.startsWith('/') ? `https://web.test${file}` : file);
  });
  it('prepares the original iframe only when the deployment allows YouTube', () => {
    const selected = { ...video, source_type: 'youtube' as const, youtube_embed_url: 'https://www.youtube.com/embed/test' };
    const enabled = prepare(selected); expect(enabled.kind).toBe('youtube'); expect(enabled.media.type).toBe('iframe');
    expect(enabled.media.props).toMatchObject({ src: selected.youtube_embed_url, allowFullScreen: true, allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture' });
    expect(prepare(selected, '', false).kind).toBe('file');
  });
  it('preserves missing-file and initial empty-course presentation', () => {
    const missing = prepare({ ...video, file: null });
    expect(missing.kind).toBe('missing'); expect(renderToStaticMarkup(missing.media)).toContain('videos.courseDetail.videoNoFile');
    const empty = prepare(null, ''); expect(empty.kind).toBe('placeholder'); expect(empty.playback).toBeNull();
    expect(renderToStaticMarkup(empty.media)).toContain('text-center px-4');
    expect(renderToStaticMarkup(empty.overview)).toBe('<p class="text-solid-gray-600">qa.noOverview</p>');
  });
  it('renders titles and descriptions as escaped text', () => {
    const view = prepare({ ...video, title: '<img src=x onerror=alert(1)>', description: '<script>unexpected()</script>' });
    expect(renderToStaticMarkup(view.heading)).not.toContain('<img');
    const html = renderToStaticMarkup(view.overview);
    expect(html).toContain('&lt;script&gt;'); expect(html).not.toContain('<script>');
  });
});

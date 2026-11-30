import { renderToStaticMarkup } from 'react-dom/server';
import type { VideoInCourse } from '@videoq/trpc';
import type { TFunction } from 'i18next';
import { describe, expect, it, vi } from 'vitest';
import { createRequestScope, withRequestScope } from './request-scope.server';
import { courseVideoPresentation } from './course-video-presentation.server';
import { sharedCourseVideoPresentation } from './course-video-presentation.server';
import { PUBLIC_DEMO_SHARE_SLUG } from '@videoq/trpc/public-demo';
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

describe('shared course video Server presentation', () => {
  function shared(selected: VideoInCourse | null = video, slug = 'public/slug', description = 'Course description') {
    const scope = createRequestScope(new Request('https://web.test/en/share/sample'), { apiOrigin: 'https://api.test', publicOrigin: 'https://public.test', fetchApi: vi.fn(), release: 'test', environment: 'test' });
    return withRequestScope(scope, () => sharedCourseVideoPresentation(selected, description, t, slug));
  }
  it.each(['uploads/video.mp4', '/media/video.mp4', 'https://public.test/media/video.mp4?version=1&share_slug=old'])('adds the shared capability only to API-origin media: %s', file => {
    const url = new URL(shared({ ...video, file }).media.props.src as string);
    expect(url.origin).toBe('https://public.test');
    expect(url.searchParams.get('share_slug')).toBe('public/slug');
    if (file.includes('version')) expect(url.searchParams.get('version')).toBe('1');
  });
  it('keeps an external signed media URL byte-for-byte and excludes unused source data', () => {
    const file = 'https://storage.test/video.mp4?X-Amz-Signature=abc%2Fdef&expires=99';
    const view = shared({ ...video, file });
    expect(view.media.props.src).toBe(file);
    expect(JSON.stringify(view)).not.toContain('private-provider');
    expect(view.playback).toEqual({ id: 7, source_type: 'uploaded' });
  });
  it('retains shared placeholder/missing labels and the existing public iframe contract', () => {
    expect(renderToStaticMarkup(shared(null).media)).toContain('videos.shared.playerPlaceholder');
    expect(renderToStaticMarkup(shared({ ...video, file: null }).media)).toContain('videos.shared.videoNoFile');
    const view = shared({ ...video, source_type: 'youtube', youtube_embed_url: 'https://www.youtube.com/embed/public' });
    expect(view.media.type).toBe('iframe'); expect(view.media.props.src).toBe('https://www.youtube.com/embed/public');
  });
  it('removes registration fingerprints only for the public demo overview', () => {
    const selected = { ...video, description: '[videoq-campus-basics-v1] Lesson overview' };
    const description = 'provision sha256:' + 'a'.repeat(64);
    const demo = renderToStaticMarkup(shared(selected, PUBLIC_DEMO_SHARE_SLUG, description).overview);
    expect(demo).toContain('Lesson overview'); expect(demo).not.toContain('sha256:'); expect(demo).not.toContain('videoq-campus-basics');
    const ordinary = renderToStaticMarkup(shared(selected, 'ordinary', description).overview);
    expect(ordinary).toContain('sha256:'); expect(ordinary).toContain('videoq-campus-basics');
  });
});

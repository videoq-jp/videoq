import { describe, expect, it, vi } from 'vitest';
import {
  type ApiFetcher,
  escapeHtml, fetchPublicCourse, jsonForScript, publicCourseHtml, publicCourseJsonLd, publicCourseSlug, sitemapXml, summary,
  type PublicCoursePayload,
} from '../worker/public-course';

const course: PublicCoursePayload = {
  slug: 'intro-ai', name: 'Intro <AI>', description: 'Learn "AI" & more', tier: 'third_party', indexable: true,
  updated_at: '2026-12-19T00:00:00.000Z',
  videos: [{ title: 'Lesson </script>', description: '', youtube_video_id: 'abcdefghijk' }, { title: 'No id', description: '', youtube_video_id: 'bad id' }],
};

describe('public course rendering (#2178)', () => {
  it('accepts only canonical slugs', () => {
    expect(publicCourseSlug('/c/intro-ai')).toBe('intro-ai');
    expect(publicCourseSlug('/c/Intro-AI')).toBe('intro-ai');
    expect(publicCourseSlug('/c/ab')).toBeNull();
    expect(publicCourseSlug('/c/a--b')).toBeNull();
    expect(publicCourseSlug('/c/intro/extra')).toBeNull();
  });

  it('escapes course text in static HTML and links only valid YouTube IDs', () => {
    const html = publicCourseHtml(course, 'ja');
    expect(html).toContain('<h1>Intro &lt;AI&gt;</h1>');
    expect(html).toContain('Learn &quot;AI&quot; &amp; more');
    expect(html).toContain('Lesson &lt;/script&gt;');
    expect(html).toContain('https://www.youtube.com/watch?v=abcdefghijk');
    expect(html).not.toContain('bad id">');
  });

  it('never renders video descriptions for third-party courses', () => {
    const html = publicCourseHtml({ ...course, videos: [{ title: 'T', description: 'Someone else\'s text', youtube_video_id: 'abcdefghijk' }] }, 'en');
    expect(html).not.toContain('Someone else');
    const owned = publicCourseHtml({ ...course, tier: 'owner_verified', videos: [{ title: 'T', description: 'My own text', youtube_video_id: 'abcdefghijk' }] }, 'en');
    expect(owned).toContain('My own text');
  });

  it('keeps JSON-LD inside its script element', () => {
    const json = publicCourseJsonLd(course, 'https://videoq.jp/c/intro-ai', 'ja');
    expect(json).not.toContain('</script>');
    const parsed = JSON.parse(json) as { '@type': string; hasPart: { embedUrl: string }[]; isAccessibleForFree: boolean };
    expect(parsed['@type']).toBe('Course');
    expect(parsed.isAccessibleForFree).toBe(true);
    expect(parsed.hasPart).toEqual([expect.objectContaining({ embedUrl: 'https://www.youtube-nocookie.com/embed/abcdefghijk' })]);
    expect(jsonForScript({ a: '< >' })).toBe('{"a":"\\u003c\\u2028\\u003e"}');
  });

  it('summarizes long descriptions by characters', () => {
    expect(summary('あ'.repeat(200), 10)).toBe(`${'あ'.repeat(9)}…`);
    expect(summary('  a \n b  ')).toBe('a b');
  });

  it('lists only valid slugs in the sitemap', () => {
    const xml = sitemapXml('https://videoq.jp', [{ slug: 'intro-ai', last_modified: '2026-12-19T00:00:00.000Z' }, { slug: '<bad>', last_modified: 'x' }]);
    expect(xml).toContain('<loc>https://videoq.jp/c/intro-ai</loc>');
    expect(xml).not.toContain('bad');
    expect(escapeHtml(`'`)).toBe('&#39;');
  });

  it('distinguishes an unknown course from an unreachable API', async () => {
    expect(await fetchPublicCourse(undefined, 'https://videoq.jp', 'intro-ai')).toBeUndefined();
    const api = (status: number, body: unknown) => ({ fetch: vi.fn(async () => new Response(JSON.stringify(body), { status })) }) as unknown as ApiFetcher;
    expect(await fetchPublicCourse(api(404, {}), 'https://videoq.jp', 'intro-ai')).toBeNull();
    expect(await fetchPublicCourse(api(500, {}), 'https://videoq.jp', 'intro-ai')).toBeUndefined();
    expect(await fetchPublicCourse(api(200, { nope: true }), 'https://videoq.jp', 'intro-ai')).toBeUndefined();
    expect(await fetchPublicCourse(api(200, course), 'https://videoq.jp', 'intro-ai')).toEqual(course);
  });
});

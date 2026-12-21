/**
 * Server-rendered public course pages and their sitemap (#2178).
 * Course data comes from the API's read-only /api/public endpoints through the API service
 * binding. The SPA then mounts over the static content for playback and questions.
 */

export type PublicCoursePayload = {
  slug: string;
  name: string;
  description: string;
  tier: 'owner_verified' | 'third_party';
  indexable: boolean;
  updated_at: string;
  videos: { title: string; description: string; youtube_video_id: string | null }[];
};

/** The API service binding; a structural type so this module also typechecks outside the Worker. */
export type ApiFetcher = { fetch(request: Request): Promise<Response> };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export function publicCourseSlug(path: string): string | null {
  const match = path.match(/^\/c\/([^/]+)$/);
  const slug = match?.[1]?.toLowerCase() ?? null;
  return slug && slug.length >= 3 && slug.length <= 64 && SLUG.test(slug) ? slug : null;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

/** JSON inside <script> must not be able to close the element. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export function summary(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const chars = Array.from(flat);
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : flat;
}

function isPayload(value: unknown): value is PublicCoursePayload {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.slug === 'string' && typeof v.name === 'string' && typeof v.description === 'string'
    && (v.tier === 'owner_verified' || v.tier === 'third_party') && typeof v.indexable === 'boolean'
    && typeof v.updated_at === 'string' && Array.isArray(v.videos)
    && v.videos.every(video => typeof video === 'object' && video !== null && typeof (video as Record<string, unknown>).title === 'string');
}

/** Fetch course data; `null` for an unknown course, `undefined` when the API is unreachable. */
export async function fetchPublicCourse(api: ApiFetcher | undefined, origin: string, slug: string): Promise<PublicCoursePayload | null | undefined> {
  if (!api) return undefined;
  try {
    const response = await api.fetch(new Request(`${origin}/api/public/courses/${encodeURIComponent(slug)}`, { headers: { Accept: 'application/json' } }));
    if (response.status === 404) { await response.body?.cancel(); return null; }
    if (!response.ok) { await response.body?.cancel(); return undefined; }
    const body: unknown = await response.json();
    return isPayload(body) ? body : undefined;
  } catch {
    return undefined;
  }
}

/** Static content placed in #root for crawlers and first paint; the SPA replaces it. */
export function publicCourseHtml(course: PublicCoursePayload, locale: 'ja' | 'en'): string {
  const watch = locale === 'ja' ? 'YouTubeで見る' : 'Watch on YouTube';
  const items = course.videos.map(video => {
    const id = video.youtube_video_id && YOUTUBE_ID.test(video.youtube_video_id) ? video.youtube_video_id : null;
    // Third-party descriptions are already removed by the API; render only what it returned.
    const description = course.tier === 'owner_verified' && video.description ? `<p>${escapeHtml(summary(video.description, 300))}</p>` : '';
    const link = id ? ` <a href="https://www.youtube.com/watch?v=${id}" rel="noopener">${watch}</a>` : '';
    return `<li><h2>${escapeHtml(video.title)}</h2>${description}${link}</li>`;
  }).join('');
  return `<main data-public-course-ssr><h1>${escapeHtml(course.name)}</h1><p>${escapeHtml(course.description)}</p><ol>${items}</ol></main>`;
}

export function publicCourseJsonLd(course: PublicCoursePayload, url: string, locale: 'ja' | 'en'): string {
  return jsonForScript({
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: course.name,
    description: summary(course.description, 500),
    url,
    inLanguage: locale,
    isAccessibleForFree: true,
    provider: { '@type': 'Organization', name: 'VideoQ', url: 'https://videoq.jp/' },
    hasPart: course.videos.flatMap(video => video.youtube_video_id && YOUTUBE_ID.test(video.youtube_video_id) ? [{
      '@type': 'VideoObject',
      name: video.title,
      embedUrl: `https://www.youtube-nocookie.com/embed/${video.youtube_video_id}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${video.youtube_video_id}/hqdefault.jpg`,
      uploadDate: course.updated_at,
      ...(course.tier === 'owner_verified' && video.description ? { description: summary(video.description, 300) } : {}),
    }] : []),
  });
}

export function sitemapXml(origin: string, courses: { slug: string; last_modified: string }[]): string {
  const urls = courses.filter(course => SLUG.test(course.slug)).map(course =>
    `<url><loc>${escapeHtml(`${origin}/c/${course.slug}`)}</loc><lastmod>${escapeHtml(course.last_modified)}</lastmod></url>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`;
}

export async function fetchPublicSitemap(api: ApiFetcher | undefined, origin: string): Promise<{ slug: string; last_modified: string }[]> {
  if (!api) return [];
  try {
    const response = await api.fetch(new Request(`${origin}/api/public/sitemap`, { headers: { Accept: 'application/json' } }));
    if (!response.ok) { await response.body?.cancel(); return []; }
    const body: unknown = await response.json();
    const courses = typeof body === 'object' && body !== null ? (body as { courses?: unknown }).courses : undefined;
    return Array.isArray(courses)
      ? courses.filter((entry): entry is { slug: string; last_modified: string } =>
        typeof entry === 'object' && entry !== null && typeof (entry as { slug?: unknown }).slug === 'string'
        && typeof (entry as { last_modified?: unknown }).last_modified === 'string')
      : [];
  } catch {
    return [];
  }
}

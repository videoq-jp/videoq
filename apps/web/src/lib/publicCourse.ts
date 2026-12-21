/** The public page of a public course (#2175); share links use /share/{slug}. */
export function publicCourseUrl(slug: string, origin = typeof window === 'undefined' ? '' : window.location.origin) {
  return `${origin}/c/${slug}`;
}

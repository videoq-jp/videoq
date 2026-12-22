/** Page paths are shared by SEO, Worker routing, and the routing contract test. */
export const STATIC_PUBLIC_PATHS = ['/', '/pricing', '/terms', '/privacy', '/refund', '/legal', '/guides', '/try'] as const;
export const NOINDEX_PREFIXES = ['/login', '/signup', '/reset-password', '/change-email', '/consent', '/moodle/connect', '/teaching/connect', '/moodle/manage', '/videos', '/settings', '/admin', '/share', '/course-invitations'] as const;
export const APPLICATION_PAGE_PATHS = [
  '/login', '/signup', '/signup/complete', '/signup/verified', '/reset-password', '/change-email', '/consent',
  '/teaching/connect', '/moodle/connect', '/moodle/manage', '/course-invitations/:token', '/share/:token', '/c/:slug',
  '/videos', '/videos/:id', '/videos/courses', '/videos/courses/:id', '/settings', '/admin',
] as const;
export const INTERNAL_PAGE_PATHS = ['/videos/_page', '/videos/courses/_page', '/videos/courses/:id/_selection', '/share/:slug/_selection', '/share/:slug/_access'] as const;

export function matchesPagePath(pathname: string, pattern: string): boolean {
  const parts = pathname.replace(/\/+$/, '').split('/');
  const expected = pattern.split('/');
  return parts.length === expected.length && expected.every((part, index) => part.startsWith(':') ? Boolean(parts[index]) : part === parts[index]);
}

// Negative run_worker_first patterns also bypass the Worker on an asset miss.
// Leave /assets/* unmatched so only misses reach the Worker, while page HTML
// continues through locale rewriting, authentication, and security headers.
const pagePatterns = [...new Set([
  '/', '/index.html', '/en', '/en/*', '/ja', '/ja/*', '/health', '/ready',
  ...STATIC_PUBLIC_PATHS.filter(path => path !== '/').flatMap(path => [path, `${path}/`, `${path}.html`]),
  ...NOINDEX_PREFIXES.flatMap(path => [path, `${path}/*`]),
  '/guides/*', '/app-shell', '/app-shell.html',
  // Public courses (#2178) are server-rendered per course; their sitemap is generated.
  '/c', '/c/*', '/sitemap-public-courses.xml',
  ...['/api', '/.well-known', '/use-cases', '/demo', '/__events', '/__health'].flatMap(path => [path, `${path}/*`]),
])];
export const WORKER_FIRST_PATTERNS = pagePatterns.filter(pattern => !pagePatterns.some(other => other !== pattern && other.endsWith('*') && pattern.startsWith(other.slice(0, -1))));

import { NOT_FOUND_COPY, resolveFirstByteCopy } from '../src/lib/pageCopy';
import headerRules from '../public/_headers';
import { collectLandingEvent } from './landing-events';
import { serveLandingVideo } from './landing-media';
import { fetchPublicCourse, fetchPublicSitemap, publicCourseHtml, publicCourseJsonLd, publicCourseSlug, sitemapXml, summary } from './public-course';
import {
  SITE_ORIGIN,
  absoluteUrl,
  hreflangEntries,
  isNoindexPath,
  isPublicPath,
  isKnownPath,
} from '../src/lib/seo';

function splitLocale(pathname: string): { locale: 'en' | 'ja'; path: string } {
  if (pathname === '/en' || pathname.startsWith('/en/')) {
    const rest = pathname.slice(3) || '/';
    return { locale: 'en', path: rest.startsWith('/') ? rest : `/${rest}` };
  }
  return { locale: 'ja', path: pathname || '/' };
}

// The shared _headers file contains one global /* rule. Apply it to generated
// responses too: Workers Static Assets only applies it to asset responses.
const securityHeaders = [...headerRules.matchAll(/^[ \t]+([^:\r\n]+):[ \t]*(.+)$/gm)]
  .map(([, name, value]) => [name.trim(), value.trim()] as const);

function isHtml(response: Response): boolean {
  return (response.headers.get('content-type') ?? '').includes('text/html');
}

// Better Auth session cookie: `__Secure-` prefixed when served over HTTPS in production.
function hasSessionCookie(request: Request): boolean {
  return /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=[^;]/.test(request.headers.get('cookie') ?? '');
}

async function serve(request: Request, env: WebEnv): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;

  if (url.hostname === 'www.videoq.jp') {
    url.protocol = 'https:';
    url.hostname = 'videoq.jp';
    url.port = '';
    return Response.redirect(url.href, 301);
  }

  if (pathname === '/__events/landing') {
    return collectLandingEvent(request, env.ENVIRONMENT);
  }
  if (pathname === '/__health/web') {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
    if (!env.VERSION?.id || !/^[a-zA-Z0-9_-]+$/.test(env.VERSION.id)) return new Response(null, { status: 503, headers });
    return new Response(request.method === 'HEAD' ? null : JSON.stringify({ status: 'ok', release: env.VERSION.id, profile: 'spa' }), { headers });
  }
  if (/^\/demo\/(explain|student-demo|provider-demo)-(ja|en)\.mp4$/.test(pathname)) {
    return serveLandingVideo(request, env.ASSETS);
  }

  // Search Console still discovers these old marketing URLs. Redirect only
  // the two matching use cases, directly to their current localized guides.
  const legacyUseCase = pathname.match(/^\/(?:(ja|en)\/)?use-cases\/(education|corporate-training)\/?$/);
  if (legacyUseCase && (request.method === 'GET' || request.method === 'HEAD')) {
    const guide = legacyUseCase[2] === 'education' ? 'class-recordings-for-review' : 'training-video-questions';
    url.pathname = `${legacyUseCase[1] === 'en' ? '/en' : ''}/guides/${guide}`;
    return Response.redirect(url.href, 301);
  }

  if (pathname === '/ja' || pathname === '/ja/' || pathname.startsWith('/ja/')) {
    const rest = pathname === '/ja' || pathname === '/ja/' ? '/' : pathname.slice(3);
    // Assign the pathname so /ja//example.com cannot become an external redirect.
    url.pathname = rest;
    return Response.redirect(url.href, 301);
  }

  // Production API routes run before this custom-domain Worker. Do not mask
  // missing API routes with the SPA, or connect public previews to production.
  if (pathname === '/api' || pathname.startsWith('/api/') ||
      pathname === '/.well-known' || pathname.startsWith('/.well-known/') ||
      pathname === '/health' || pathname === '/ready') {
    return new Response('Not Found', { status: 404 });
  }

  const { locale, path } = splitLocale(pathname);
  const readable = request.method === 'GET' || request.method === 'HEAD';
  if (path === '/sitemap-public-courses.xml' && locale === 'ja' && readable) {
    const courses = env.ENVIRONMENT === 'production' ? await fetchPublicSitemap(env.API, SITE_ORIGIN) : [];
    return new Response(sitemapXml(SITE_ORIGIN, courses), {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
    });
  }
  const publicSlug = publicCourseSlug(path);
  if (publicSlug && readable) {
    if (path !== `/c/${publicSlug}`) {
      url.pathname = `${locale === 'en' ? '/en' : ''}/c/${publicSlug}`;
      return Response.redirect(url.href, 301);
    }
    return renderPublicCourse(request, env, url, locale, publicSlug);
  }
  // Static hits are served without invoking this Worker. A miss must remain a
  // non-HTML 404, rather than becoming an application shell with immutable TTL.
  const opaqueTokenPage = /^\/(?:share|course-invitations)\/[^/]+$/.test(path);
  const fileRequest = /\.[^/]+$/.test(pathname) && !opaqueTokenPage;
  if (pathname.startsWith('/assets/') || fileRequest) {
    const original = await env.ASSETS.fetch(request);
    if (original.status < 400 && !isHtml(original)) return original;
    await original.body?.cancel();
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
  }
  // One URL per page, so crawlers never split signals across slash variants.
  if (pathname === '/en' || (pathname.length > 1 && pathname !== '/en/' && pathname.endsWith('/'))) {
    url.pathname = pathname === '/en' ? '/en/' : `/${pathname.replace(/^\/+|\/+$/g, '')}`;
    return Response.redirect(url.href, 301);
  }
  const shell = () => env.ASSETS.fetch(new URL('/app-shell', url));
  // HTMLRewriter cannot transform the bodyless response to HEAD. Render as GET;
  // the response wrapper below drops the body again.
  const assetRequest = request.method === 'HEAD' ? new Request(request, { method: 'GET' }) : request;
  // The static landing document has no session runtime. A signed-in visitor
  // opening "/" directly (e.g. right after OAuth/magic-link sign-in) must get
  // the SPA so HomeDashboard renders. Only the cookie's presence is checked;
  // the app validates it, and an expired cookie falls back to the landing page.
  const readsSession = request.method === 'GET' || request.method === 'HEAD';
  const signedInHome = path === '/' && readsSession && hasSessionCookie(request);
  // The static pricing document renders the signed-out header and has no app
  // navigation. A signed-in visitor gets the SPA, whose PricingPage keeps the
  // account-aware header and sign-out. Anonymous visitors and crawlers (no
  // cookie) still receive the static document. Unlike "/", this carries no
  // noindex or first-paint hint: the page stays indexable and PricingPage
  // does not read the hint.
  const signedInPricing = path === '/pricing' && readsSession && hasSessionCookie(request);
  const isApp = signedInHome || signedInPricing || (!isPublicPath(path) && isNoindexPath(path) && isKnownPath(path));
  let response = isApp ? await shell() : await env.ASSETS.fetch(assetRequest);
  // Unknown paths answer 404 and the same React app renders the message. The
  // shell's own URL lands here too, so it cannot be indexed as a page.
  const notFound = !isApp && (response.status === 404 || (!isPublicPath(path) && isHtml(response)));
  if (notFound) {
    const { body, headers } = await shell();
    response = new Response(body, { status: 404, headers });
  }
  if (!isHtml(response)) {
    return response;
  }

  const copy = notFound ? NOT_FOUND_COPY[locale] : resolveFirstByteCopy(locale, path);
  const robots = env.ENVIRONMENT !== 'production' || notFound || signedInHome || isNoindexPath(path)
    ? 'noindex, nofollow' : 'index, follow';
  const canonical = absoluteUrl(path, locale);
  const alternates = hreflangEntries(path);

  const rewritten = new HTMLRewriter()
    .on('html', {
      element(el) {
        el.setAttribute('lang', locale);
        // Fixed value only, never derived from the cookie. A rendering hint for
        // the SPA's first paint, not an authentication decision.
        if (signedInHome) el.setAttribute('data-signed-in', '1');
      },
    })
    .on('title', {
      element(el) {
        el.setInnerContent(copy.title);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute('content', copy.description);
      },
    })
    .on('meta[name="robots"]', {
      element(el) {
        el.setAttribute('content', robots);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute('content', copy.title);
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute('content', copy.description);
      },
    })
    .on('meta[property="og:locale"]', {
      element(el) {
        el.setAttribute('content', locale === 'ja' ? 'ja_JP' : 'en_US');
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute('content', canonical);
      },
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute('href', canonical);
      },
    })
    .on('link[rel="alternate"][hreflang]', {
      element(el) {
        const lang = el.getAttribute('hreflang');
        const match = alternates.find((entry) => entry.lang === lang);
        if (match) el.setAttribute('href', match.href);
      },
    })
    .transform(response);
  // The source asset validator does not describe the rewritten representation.
  rewritten.headers.delete('etag');
  rewritten.headers.delete('content-length');
  return rewritten;
}

async function renderPublicCourse(request: Request, env: WebEnv, url: URL, locale: 'ja' | 'en', slug: string): Promise<Response> {
  const course = await fetchPublicCourse(env.API, SITE_ORIGIN, slug);
  const shellRequest = new URL('/app-shell', url);
  const shell = await env.ASSETS.fetch(shellRequest);
  if (course === null) {
    return new HTMLRewriter()
      .on('html', { element(el) { el.setAttribute('lang', locale); } })
      .on('title', { element(el) { el.setInnerContent(NOT_FOUND_COPY[locale].title); } })
      .on('meta[name="robots"]', { element(el) { el.setAttribute('content', 'noindex, nofollow'); } })
      .transform(new Response(shell.body, { status: 404, headers: shell.headers }));
  }
  const path = `/c/${slug}`;
  const canonical = absoluteUrl(path, locale);
  const alternates = hreflangEntries(path);
  // Without data (development, previews, or an API outage) the SPA still works, but nothing is indexed.
  const indexable = env.ENVIRONMENT === 'production' && course !== undefined && course.indexable;
  const title = course ? `${course.name} | VideoQ` : 'VideoQ';
  const description = course ? summary(course.description) : '';
  const rewritten = new HTMLRewriter()
    .on('html', { element(el) { el.setAttribute('lang', locale); } })
    .on('title', { element(el) { el.setInnerContent(title); } })
    .on('meta[name="description"]', { element(el) { el.setAttribute('content', description); } })
    .on('meta[name="robots"]', { element(el) { el.setAttribute('content', indexable ? 'index, follow' : 'noindex, nofollow'); } })
    .on('meta[property="og:title"]', { element(el) { el.setAttribute('content', title); } })
    .on('meta[property="og:description"]', { element(el) { el.setAttribute('content', description); } })
    .on('meta[property="og:locale"]', { element(el) { el.setAttribute('content', locale === 'ja' ? 'ja_JP' : 'en_US'); } })
    .on('meta[property="og:url"]', { element(el) { el.setAttribute('content', canonical); } })
    .on('link[rel="canonical"]', { element(el) { el.setAttribute('href', canonical); } })
    .on('link[rel="alternate"][hreflang]', {
      element(el) {
        const match = alternates.find(entry => entry.lang === el.getAttribute('hreflang'));
        if (match) el.setAttribute('href', match.href);
      },
    })
    .on('head', {
      element(el) {
        if (course) el.append(`<script type="application/ld+json">${publicCourseJsonLd(course, canonical, locale)}</script>`, { html: true });
      },
    })
    .on('#root', { element(el) { if (course) el.setInnerContent(publicCourseHtml(course, locale), { html: true }); } })
    .transform(new Response(shell.body, { status: 200, headers: shell.headers }));
  rewritten.headers.delete('etag');
  rewritten.headers.delete('content-length');
  return rewritten;
}

export default {
  async fetch(request, env) {
    const original = await serve(request, env);
    const response = new Response(request.method === 'HEAD' ? null : original.body, original);
    for (const [name, value] of securityHeaders) response.headers.set(name, value);
    if (response.headers.get("Content-Type")?.includes("text/html")) {
      if (env.VERSION?.id) response.headers.set("X-VideoQ-Release", env.VERSION.id);
      response.headers.set("X-VideoQ-Profile", "spa");
      response.headers.set("Cache-Control", "private, no-store");
      // "/" and "/pricing" are the static document or the app depending on the session cookie.
      if (/^\/(?:en\/)?(?:pricing)?$/.test(new URL(request.url).pathname)) response.headers.append("Vary", "Cookie");
      response.headers.delete("ETag");
      response.headers.delete("Last-Modified");
    }
    if (env.ENVIRONMENT !== 'production') {
      response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    }
    return response;
  },
} satisfies ExportedHandler<WebEnv>;

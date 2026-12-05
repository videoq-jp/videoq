import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { once } from 'node:events';
import { createRendererServer } from './rsc-node-server.mjs';
import { fixtureProcedure, fixtureProfile, fixtureVideo, fixturePage, fixtureCourse } from './performance-fixtures.mjs';
import fixtureApi from './fixtures/rsc-api.mjs';

let server;
let origin;
const apiRequests = [];
let cancellationStarted;
let cancellationObserved;
async function browseFixture(name, input, cookie) {
  const url = new URL(`http://fixture.invalid/api/trpc/${name}`);
  url.searchParams.set('batch', '1'); url.searchParams.set('input', JSON.stringify({ 0: input }));
  const response = await fixtureApi.fetch(new Request(url, { headers: { Cookie: cookie } }));
  return (await response.json())[0].result.data;
}

test('browse fixtures retain the original 50 rows and reproduce 216 long videos with consistent filtering and counts', async () => {
  const original = 'better-auth.session_token=member; videoq.fixture.library=multi';
  const originalTags = await browseFixture('tags.list', { limit: 100 }, original);
  assert.deepEqual(originalTags.data.map(tag => [tag.name, tag.video_count]), [['Science', 50], ['Research', 25]]);
  assert.equal((await browseFixture('videos.list', { limit: 24 }, original)).meta.total, 50);
  const cookie = 'better-auth.session_token=member; videoq.fixture.library=216-long; videoq.fixture.tags=30';
  const [first, last, tags, counts, filtered] = await Promise.all([
    browseFixture('videos.list', { limit: 24, offset: 0 }, cookie),
    browseFixture('videos.list', { limit: 24, offset: 192 }, cookie),
    browseFixture('tags.list', { limit: 100 }, cookie),
    browseFixture('videos.statusCounts', {}, cookie),
    browseFixture('videos.list', { limit: 24, status: 'processing', tags: [3] }, cookie),
  ]);
  assert.equal(first.meta.total, 216); assert.equal(first.data.length, 24); assert.equal(last.data.length, 24);
  assert.equal(new Set([...first.data, ...last.data].map(video => video.id)).size, 48);
  assert.ok(first.data.every(video => video.title.length > 100 && video.title.length <= 255));
  assert.deepEqual(new Set(first.data.map(video => video.status)), new Set(['completed', 'processing', 'error', 'pending']));
  assert.equal(tags.meta.total, 30); assert.ok(tags.data.every(tag => tag.name.length <= 50));
  assert.equal(tags.data[0].video_count, 216); assert.equal(tags.data[1].video_count, 108);
  assert.equal(counts.total, 216); assert.equal(counts.completed + counts.pending + counts.processing + counts.indexing + counts.error + counts.uploading, 216);
  assert.equal(filtered.meta.total, 54); assert.ok(filtered.data.every(video => video.status === 'processing' && video.tags.some(tag => tag.id === 3)));
});

test('browse fixtures reproduce empty catalogs, retained tags, and one or many long courses without private share slugs', async () => {
  for (const count of [0, 14, 30]) {
    const cookie = `better-auth.session_token=member; videoq.fixture.library=empty; videoq.fixture.tags=${count}`;
    assert.equal((await browseFixture('videos.list', {}, cookie)).meta.total, 0);
    assert.equal((await browseFixture('tags.list', { limit: 100 }, cookie)).meta.total, count);
    assert.equal((await browseFixture('videos.statusCounts', {}, cookie)).total, 0);
  }
  for (const [mode, total] of [['empty', 0], ['single', 1], ['30-long', 30]]) {
    const courses = await browseFixture('courses.list', { limit: 24 }, `better-auth.session_token=member; videoq.fixture.courses=${mode}`);
    assert.equal(courses.meta.total, total); assert.equal(courses.data.length, Math.min(total, 24));
    if (mode === 'empty') continue;
    assert.equal(courses.data[0].video_count, 0); assert.equal(courses.data[0].preview_video, null);
    assert.ok(courses.data.every(course => !('share_slug' in course) && typeof course.sharing_enabled === 'boolean' && course.name.length <= 255));
    if (total > 1) assert.deepEqual(new Set(courses.data.map(course => course.access_role)), new Set(['owner', 'member']));
  }
});
before(async () => {
  server = await createRendererServer({ apiOrigin: 'https://api.example.test', release: 'protocol-test', environment: 'test',
    cspStorageOrigins: 'https://storage.example.test:9443',
    fetchApi: async (request) => {
      assert.equal(new URL(request.url).origin, 'https://api.example.test');
      const url = new URL(request.url);
      const cookie = request.headers.get('Cookie') ?? '';
      apiRequests.push({ cookie, locale: request.headers.get('Accept-Language'), path: url.pathname, requestId: request.headers.get('X-VideoQ-Request-Id') });
      if (cookie === 'session=cancel') return new Promise((resolve) => {
        request.signal.addEventListener('abort', () => { cancellationObserved(); resolve(Response.json(null)); }, { once: true });
        cancellationStarted();
      });
      if (cookie === 'session=unavailable') return new Response('private upstream failure', { status: 500 });
      if (url.pathname === '/api/auth/get-session') return Response.json(!cookie ? null : {
        user: { id: cookie, email: 'must-not-be-serialized@example.test' },
        session: { expiresAt: cookie === 'session=expired' ? '2000-01-01T00:00:00Z' : '2099-01-01T00:00:00Z' },
      });
      const names = url.pathname.slice('/api/trpc/'.length).split(',');
      const inputs = JSON.parse(url.searchParams.get('input') ?? '{}');
      return Response.json(names.map((name, index) => {
        if (name === 'videos.list' && cookie === 'session=multi') return { result: { data: fixturePage(Array.from({ length: 50 }, (_, i) => ({ ...fixtureVideo, id: i + 7, title: `Lecture ${i + 1}` })), inputs[index]) } };
        if (name === 'videos.list' && cookie === 'session=library-unavailable') return { error: { message: 'private upstream list failure', code: -32603, data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: 500, path: name } } };
        if (name === 'courses.list' && cookie === 'session=course-multi') return { result: { data: fixturePage(Array.from({ length: 50 }, (_, i) => ({ ...fixtureCourse, id: i + 1, name: `Course ${i + 1}`, access_role: i < 30 ? 'owner' : 'member' })), inputs[index]) } };
        if (name === 'courses.list' && cookie === 'session=course-empty') return { result: { data: fixturePage([], inputs[index]) } };
        if (name === 'courses.list' && cookie === 'session=course-unavailable') return { error: { message: 'private course diagnostic', code: -32603, data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: 500, path: name } } };
        if (name === 'courses.get' && cookie === 'session=selection-unavailable') return { error: { message: 'private selection diagnostic', code: -32603, data: { httpStatus: 500 } } };
        if (name === 'courses.get' && cookie === 'session=selection-denied') return { error: { message: 'private selection diagnostic', code: -32603, data: { httpStatus: 403 } } };
        if (name === 'courses.get' && ['session=course-missing', 'session=course-gone'].includes(cookie)) return { error: { message: 'private deleted course diagnostic', code: -32004, data: { code: 'NOT_FOUND', httpStatus: cookie === 'session=course-gone' ? 410 : 404, path: name } } };
        if (name === 'account.me') return { result: { data: { ...fixtureProfile, is_admin: cookie === 'session=admin' } } };
        if (name === 'courses.shared' && inputs[index]?.slug === 'revoked') return {
          error: { message: 'private share error', code: -32004, data: { code: 'NOT_FOUND', httpStatus: 404, path: name } },
        };
        return { result: { data: fixtureProcedure(name, inputs[index] ?? {}) } };
      }));
    } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { if (server) { server.closeAllConnections(); await new Promise((done) => server.close(done)); } });

test('disconnecting a Node HTTP client cancels its server API request', { timeout: 5000 }, async () => {
  const started = new Promise((resolve) => { cancellationStarted = resolve; });
  const observed = new Promise((resolve) => { cancellationObserved = resolve; });
  const controller = new AbortController();
  const pending = fetch(origin + '/videos', { signal: controller.signal, headers: { Cookie: 'session=cancel' } });
  try {
    await started;
    const rejected = assert.rejects(pending);
    controller.abort();
    await Promise.all([rejected, observed]);
  } finally { controller.abort(); }
});

test('renders nonce-protected localized HTML and private Flight payloads', async () => {
  for (const [path, lang] of [['/login', 'ja'], ['/en/login', 'en']]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-videoq-release'), 'protocol-test');
    const csp = response.headers.get('content-security-policy');
    assert.match(csp, /connect-src[^;]*https:\/\/storage.example.test:9443/);
    const nonce = csp.match(/'nonce-([^']+)'/)[1];
    const html = await response.text();
    assert.match(html, new RegExp(`<html lang="${lang}"`));
    const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)];
    assert.ok(scripts.length > 0);
    for (const [, attributes] of scripts) assert.ok(attributes.includes(`nonce="${nonce}"`));
    const flight = await fetch(origin + path + '.rsc');
    assert.equal(flight.status, 200);
    assert.match(flight.headers.get('content-type'), /^text\/x-component/);
    assert.equal(flight.headers.get('cache-control'), 'private, no-store');
    assert.ok((await flight.text()).length > 0);
  }
});

test('parallel authenticated admin requests retain their own identity, permissions and language', async () => {
  const cases = [['/admin', 'session=admin', 200, 'ja'], ['/en/admin', 'session=member', 403, 'en']];
  const results = await Promise.all(cases.map(async ([path, cookie, status, locale]) => {
    const response = await fetch(origin + path, { headers: { Cookie: cookie } });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const html = await response.text();
    assert.match(html, new RegExp(`<html lang="${locale}"`));
    assert.doesNotMatch(html, /must-not-be-serialized/);
    return { cookie, locale };
  }));
  for (const { cookie, locale } of results) {
    const requests = apiRequests.filter((entry) => entry.cookie === cookie);
    assert.equal(requests.length, 2);
    assert.ok(requests.every((entry) => entry.locale === locale));
  }
});

test('expired sessions redirect and unavailable authentication fails closed', async () => {
  const expired = await fetch(origin + '/en/videos', { headers: { Cookie: 'session=expired' }, redirect: 'manual' });
  assert.equal(expired.status, 302);
  assert.match(expired.headers.get('location'), /^\/en\/login\?next=/);
  const failed = await fetch(origin + '/videos', { headers: { Cookie: 'session=unavailable' } });
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get('cache-control'), 'private, no-store');
  assert.doesNotMatch(await failed.text(), /private upstream failure/);
});

test('revoked public shares retain API not-found status without leaking error detail', async () => {
  for (const path of ['/share/revoked', '/share/revoked.rsc']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.doesNotMatch(await response.text(), /private share error/);
  }
});

test('public documents do not require authentication or renderer API requests', async () => {
  const before = apiRequests.length;
  const response = await fetch(origin + '/', { headers: { Cookie: 'session=unavailable' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  await response.body.cancel();
  assert.equal(apiRequests.length, before);
});

test('a presented session selects the private root without making anonymous roots private', async () => {
  const redirect = await fetch(origin + '/', { redirect: 'manual', headers: { Cookie: 'better-auth.session_token=member' } });
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('location'), '/videos');
  assert.equal(redirect.headers.get('cache-control'), 'private, no-store');
  await redirect.body?.cancel();
  const response = await fetch(origin + '/', { headers: { Cookie: 'better-auth.session_token=member' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const html = await response.text();
  assert.match(html, /<h1[^>]*>ホーム<\/h1>/);
  assert.equal(new URL(response.url).pathname, '/videos');
  assert.match(html, /<title>ホーム \| VideoQ<\/title>/);
  assert.ok(html.includes('計測用の講義動画'));
  assert.doesNotMatch(html, /performance@example\.test|must-not-be-serialized|\/assets\/LegacyApp-/);
  for (const path of ['/_.rsc', '/en/_.rsc']) {
    const flight = await fetch(origin + path, { headers: { Cookie: 'better-auth.session_token=member' } });
    assert.equal(flight.status, 202, path);
    assert.match(flight.headers.get('content-type'), /^text\/x-component/);
    const payload = await flight.text();
    assert.match(payload, /"type":"redirect"/);
    assert.ok(payload.includes(path.startsWith('/en/') ? '/en/videos' : '/videos'));
  }
});

test('directory Flight redirects preserve the document return URL for expired sessions', async () => {
  const response = await fetch(origin + '/en/videos/_.rsc?tab=all', { redirect: 'manual', headers: { Cookie: 'session=expired' } });
  assert.equal(response.status, 202, 'Flight carries redirects in its payload');
  assert.match(response.headers.get('content-type'), /^text\/x-component/);
  const payload = await response.text();
  assert.match(payload, /"type":"redirect"/);
  assert.ok(payload.includes(JSON.stringify('/en/login?next=%2Fen%2Fvideos%3Ftab%3Dall')));
});

test('stale route manifests require document reload and current manifests remain usable', async () => {
  const flight = await fetch(origin + '/login.rsc');
  const payload = await flight.text();
  const version = payload.match(/"clientVersion":"([^"]+)"/)?.[1];
  assert.ok(version, 'Flight includes the framework client build version');
  const stale = await fetch(origin + '/login.manifest?version=previous-release');
  assert.equal(stale.status, 204);
  assert.equal(stale.headers.get('X-Remix-Reload-Document'), 'true');
  assert.equal(stale.headers.get('cache-control'), 'private, no-store');
  const current = await fetch(origin + '/login.manifest?version=' + encodeURIComponent(version));
  assert.equal(current.status, 200);
  assert.match(current.headers.get('content-type'), /^text\/x-component/);
  assert.ok((await current.text()).length);
});

test('redirects unauthenticated private routes and preserves locale and return URL', async () => {
  const response = await fetch(origin + '/en/videos?q=fixture', { redirect: 'manual' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/en/login?next=%2Fen%2Fvideos%3Fq%3Dfixture');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('HEAD has the same HTML metadata without a response body', async () => {
  const response = await fetch(origin + '/login', { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(await response.text(), '');
});

test('keeps source maps, missing chunks and API routes out of the HTML fallback', async () => {
  for (const path of ['/assets/missing.js', '/assets/private.js.map', '/api', '/api/auth/get-session', '/.well-known']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 404, path);
    assert.doesNotMatch(await response.text(), /<html/);
  }
});

test('rejects mutation requests without executing the renderer', async () => {
  const response = await fetch(origin + '/login', { method: 'POST', body: 'fixture' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, HEAD');
});


test('server library documents contain results, filters and one persistent application frame', async () => {
  for (const [path, title] of [['/videos', 'ホーム | VideoQ'], ['/en/videos', 'Home | VideoQ']]) {
    const response = await fetch(origin + path, { headers: { Cookie: 'session=member' } });
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.ok(html.includes(`<title>${title}</title>`));
    assert.match(html, /計測用の講義動画/);
    assert.match(html, /name="q"/);
    const sort = html.match(/<select\b[^>]*id="videos-sort"[^>]*>[\s\S]*?<\/select>/)?.[0];
    assert.ok(sort, 'The native sort control must already be in the server document');
    assert.match(sort, /name="ordering"/);
    for (const ordering of ['uploaded_at_desc', 'uploaded_at_asc', 'title_asc']) assert.ok(sort.includes(`value="${ordering}"`));
    assert.match(html, /fonts\.googleapis\.com\/css2\?family=Noto\+Sans\+JP/);
    assert.equal((html.match(/<main[ >]/g) ?? []).length, 1);
    assert.doesNotMatch(html, /\/assets\/LegacyApp-/);
  }
  const missing = await fetch(origin + '/en/videos?q=not-present', { headers: { Cookie: 'session=member' } });
  const html = await missing.text();
  assert.equal(missing.status, 200);
  assert.match(html, /No videos match these conditions/);
  assert.match(html, /<ul(?=[^>]*hidden)(?=[^>]*grid)[^>]*>/, 'empty results keep the controller mounted to clear remembered pages');
  assert.doesNotMatch(html, /href="\/en\/videos\/7"/);
});


test('a library query failure retains navigation and one main landmark without upstream details', async () => {
  const response = await fetch(origin + '/en/videos', { headers: { Cookie: 'session=library-unavailable' } });
  const html = await response.text();
  assert.equal(response.status, 503);
  assert.match(html, /role="alert"/);
  assert.match(html, /name="q"/);
  assert.match(html, /data-library-status="completed"/);
  assert.match(html, /data-library-action="upload"/);
  assert.match(html, /<nav[^>]*aria-label="Primary navigation"/);
  assert.equal((html.match(/<main[ >]/g) ?? []).length, 1);
  assert.doesNotMatch(html, /private upstream list failure/);
  const flight = await fetch(origin + '/en/videos.rsc?q=lecture&status=completed', { headers: { Cookie: 'session=library-unavailable' } });
  const payload = await flight.text();
  assert.equal(flight.status, 503);
  assert.match(flight.headers.get('content-type'), /^text\/x-component/);
  assert.match(flight.headers.get('cache-control'), /no-store/);
  const root = JSON.parse(payload.split('\n').find(line => line.startsWith('0:')).slice(2));
  assert.equal(root.loaderData['video-library-en'].title, 'Home | VideoQ');
  assert.ok(root.matches.some(match => match.id === 'video-library-en'));
  assert.match(payload, /lecture/);
  assert.doesNotMatch(payload, /private upstream list failure/);
});

test('an infinite-scroll Flight returns the next rows without patching the visible application or list', async () => {
  const start = apiRequests.length;
  const base = '10000000-0000-4000-8000-000000000001';
  const response = await fetch(origin + `/en/videos/_page.rsc?page=2&_append=${base}&_routes=video-library-page-en`, { headers: { Cookie: 'session=multi' } });
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/x-component/);
  const payload = JSON.parse(body.split('\n').find(line => line.startsWith('0:')).slice(2));
  const append = payload.loaderData['video-library-page-en'].append;
  assert.deepEqual({ ok: append.ok, base: append.base, subject: append.subject, page: append.page, hasNext: append.hasNext }, { ok: true, base, subject: 'session=multi', page: 2, hasNext: true });
  assert.match(body, /Lecture 25/); assert.match(body, /Lecture 48/);
  assert.doesNotMatch(body, /Lecture 1"|must-not-be-serialized/);
  assert.ok(payload.matches.every(match => !['video-library-en', '../../application-route'].includes(match.id)));
  assert.deepEqual(apiRequests.slice(start).filter(entry => entry.path.startsWith('/api/trpc/')).map(entry => entry.path), ['/api/trpc/videos.list']);
  assert.match(response.headers.get('cache-control'), /no-store/);
});

test('server course documents preserve original rows, create controls and empty/error states', async () => {
  for (const base of ['/videos/courses', '/en/videos/courses']) {
    const response = await fetch(origin + base, { headers: { Cookie: 'session=member' } });
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /計測用の講座/);
    assert.equal((html.match(/<main[ >]/g) ?? []).length, 1);
    assert.doesNotMatch(html, /\/assets\/LegacyApp-|must-not-be-serialized@example.test/);
    const empty = await fetch(origin + base, { headers: { Cookie: 'session=course-empty' } });
    const emptyHtml = await empty.text();
    assert.equal(empty.status, 200);
    assert.match(emptyHtml, /data-slot="utility-link"/);
    assert.match(emptyHtml, /href="(?:\/en)?\/videos"/);
    const failed = await fetch(origin + base, { headers: { Cookie: 'session=course-unavailable' } });
    const failedHtml = await failed.text();
    assert.equal(failed.status, 503);
    assert.match(failedHtml, /role="alert"/);
    assert.match(failedHtml, /aria-busy="false"/);
    assert.doesNotMatch(failedHtml, /private course diagnostic/);
  }
});

test('course pagination Flight carries isolated owned and joined prepared rows', async () => {
  const base = '10000000-0000-4000-8000-000000000001';
  const response = await fetch(origin + `/en/videos/courses/_page.rsc?page=2&_append=${base}&_routes=course-page-en`, { headers: { Cookie: 'session=course-multi' } });
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const root = JSON.parse(body.split('\n').find(line => line.startsWith('0:')).slice(2));
  const append = root.loaderData['course-page-en'].append;
  assert.equal(append.subject, 'session=course-multi'); assert.equal(append.page, 2); assert.equal(append.hasNext, true);
  assert.deepEqual(append.owned.map(row => row.id), [25, 26, 27, 28, 29, 30]);
  assert.equal(append.joined.length, 18);
  assert.ok(root.matches.every(match => !['course-list-en', '../../application-route'].includes(match.id)));
  assert.match(body, /Course 25/); assert.match(body, /Course 48/);
  assert.doesNotMatch(body, /private course diagnostic|"courses":|"account":/);
});

test('course selection Flight preserves private prepared media and isolated routing', async () => {
  const view = '10000000-0000-4000-8000-000000000001', token = '20000000-0000-4000-8000-000000000002';
  for (const [base, routeId] of [['/videos/courses/42', 'course-selection-ja'], ['/en/videos/courses/42', 'course-selection-en']]) {
    const from = apiRequests.length;
    const url = `${base}/_selection.rsc?_view=${view}&_request=${token}&_video=7&_routes=${routeId}`;
    const response = await fetch(origin + url, { headers: { Cookie: 'session=member' } });
    const body = await response.text();
    assert.equal(response.status, 200); assert.match(response.headers.get('cache-control'), /private.*no-store/);
    const root = JSON.parse(body.split('\n').find(line => line.startsWith('0:')).slice(2));
    const selected = root.loaderData[routeId].selection;
    assert.equal(selected.ok, true); assert.equal(selected.subject, 'session=member');
    assert.equal(selected.courseId, 42); assert.equal(selected.videoId, 7);
    assert.equal(selected.view, view); assert.equal(selected.request, token);
    assert.deepEqual(selected.playback, { id: 7, source_type: 'uploaded' });
    assert.equal(selected.kind, 'file'); assert.match(body, /計測用の講義動画/);
    assert.ok(root.matches.every(match => !['course-list-ja', 'course-list-en', '../../application-route'].includes(match.id)));
    assert.doesNotMatch(body, /share_slug|"transcript":|"videos":|"account":|private selection diagnostic/);
    const reads = apiRequests.slice(from);
    assert.equal(reads.filter(read => read.path === '/api/auth/get-session').length, 1);
    assert.equal(reads.filter(read => read.path.includes('courses.get')).length, 1);
    assert.ok(reads.every(read => !read.path.includes('account.me')));
    const missing = await fetch(origin + url.replace('_video=7', '_video=99'), { headers: { Cookie: 'session=member' } });
    assert.equal(missing.status, 404); assert.match(await missing.text(), /"ok":false/);
    const failed = await fetch(origin + url, { headers: { Cookie: 'session=selection-unavailable' } });
    const failedBody = await failed.text(); assert.equal(failed.status, 503); assert.match(failedBody, /"ok":false/); assert.doesNotMatch(failedBody, /private selection diagnostic/);
    const denied = await fetch(origin + url, { headers: { Cookie: 'session=selection-denied' } });
    const deniedBody = await denied.text(); assert.equal(denied.status, 403); assert.doesNotMatch(deniedBody, /計測用の講義動画|private selection diagnostic/);
    const expired = await fetch(origin + url, { redirect: 'manual', headers: { Cookie: 'session=expired' } });
    const destination = `${base.startsWith('/en/') ? '/en' : ''}/login?next=${encodeURIComponent(base)}`;
    assert.equal(expired.status, 202, 'Flight redirects are encoded in the component payload');
    const redirectBody = await expired.text(); assert.match(redirectBody, /"type":"redirect"/); assert.ok(redirectBody.includes(JSON.stringify(destination)));
    const documentRedirect = await fetch(origin + url.replace('/_selection.rsc', '/_selection'), { redirect: 'manual', headers: { Cookie: 'session=expired' } });
    assert.equal(documentRedirect.status, 302); assert.equal(documentRedirect.headers.get('Location'), destination);

  }
});

test('course detail renders original complete Server view in both locales without legacy bootstrap', async () => {
  for (const base of ['/videos/courses/42', '/en/videos/courses/42']) {
    const from = apiRequests.length;
    const response = await fetch(origin + base, { headers: { Cookie: 'session=member' } });
    const body = await response.text();
    assert.equal(response.status, 200); assert.match(response.headers.get('cache-control'), /private.*no-store/);
    assert.match(body, /data-course-viewer/); assert.match(body, /data-chat-frame/); assert.match(body, /<video[^>]+controls/);
    assert.match(body, /site-header-logo/); assert.doesNotMatch(body, /must-not-be-serialized@example.test|"transcript":|"share_slug":|LegacyApp/);
    const reads = apiRequests.slice(from);
    assert.equal(reads.filter(read => read.path === '/api/auth/get-session').length, 1);
    assert.equal(reads.filter(read => read.path.includes('courses.get')).length, 1);
    assert.ok(reads.every(read => !read.path.includes('account.me') && !read.path.includes('chat.')));
    const failed = await fetch(origin + base, { headers: { Cookie: 'session=selection-unavailable' } });
    assert.equal(failed.status, 503); assert.doesNotMatch(await failed.text(), /private selection diagnostic/);
    const denied = await fetch(origin + base, { headers: { Cookie: 'session=selection-denied' } });
    assert.equal(denied.status, 403); assert.doesNotMatch(await denied.text(), /private selection diagnostic/);
    const anonymous = await fetch(origin + base, { redirect: 'manual' }); assert.equal(anonymous.status, 302);
    assert.match(anonymous.headers.get('location'), /login\?next=/);
  }
});

test('missing course documents and Flight preserve localized errors and fresh root admission', async () => {
  for (const base of ['/videos/courses/42', '/en/videos/courses/42']) {
    for (const suffix of ['', '.rsc']) {
      for (const [cookie, status] of [['session=course-missing', 404], ['session=course-gone', 410]]) {
        const from = apiRequests.length;
        const response = await fetch(origin + base + suffix, { headers: { Cookie: cookie } });
        const body = await response.text();
        assert.equal(response.status, status);
        assert.equal(response.headers.get('cache-control'), 'private, no-store');
        assert.doesNotMatch(body, /private deleted course diagnostic|data-course-viewer|計測用の講義動画|must-not-be-serialized@example.test/);
        assert.match(body, new RegExp(base.startsWith('/en/') ? 'Course not found' : '講座が見つかりません'));
        assert.match(body, new RegExp(base.startsWith('/en/') ? '/en/videos/courses' : '/videos/courses'));
        const reads = apiRequests.slice(from);
        assert.equal(reads.filter(read => read.path === '/api/auth/get-session').length, 1);
        assert.equal(reads.filter(read => read.path.includes('courses.get')).length, 1);
      }
    }
  }
});

test('shared selection Flight reads only the shared API and isolates anonymous prepared media', async () => {
  const view = '10000000-0000-4000-8000-000000000001', token = '20000000-0000-4000-8000-000000000002';
  for (const [base, routeId] of [['/share/performance', 'shared-course-selection-ja'], ['/en/share/performance', 'shared-course-selection-en']]) {
    const url = `${base}/_selection.rsc?_view=${view}&_request=${token}&_video=7&_routes=${routeId}`;
    const from = apiRequests.length;
    const response = await fetch(origin + url);
    const body = await response.text();
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const root = JSON.parse(body.split('\n').find(line => line.startsWith('0:')).slice(2));
    const selection = root.loaderData[routeId].selection;
    assert.equal(selection.ok, true); assert.equal(selection.slug, 'performance');
    assert.equal(selection.courseId, 42); assert.equal(selection.videoId, 7);
    assert.equal(selection.view, view); assert.equal(selection.request, token);
    assert.deepEqual(selection.playback, { id: 7, source_type: 'uploaded' });
    assert.ok(root.matches.every(match => match.id !== '../../application-route'));
    assert.match(body, /share_slug=performance/);
    assert.doesNotMatch(body, /"transcript":|"videos":|"account":|LegacyApp/);
    const reads = apiRequests.slice(from);
    assert.equal(reads.length, 1); assert.equal(reads[0].path, '/api/trpc/courses.shared');
    const missing = await fetch(origin + url.replace('_video=7', '_video=99'));
    assert.equal(missing.status, 404); assert.match(await missing.text(), /"ok":false/);
    const revoked = await fetch(origin + url.replace('/performance/', '/revoked/'));
    assert.equal(revoked.status, 404); assert.doesNotMatch(await revoked.text(), /private share error|計測用の講義動画/);
    const outage = await fetch(origin + url, { headers: { Cookie: 'session=unavailable' } });
    assert.equal(outage.status, 503); assert.doesNotMatch(await outage.text(), /private upstream failure/);
  }
});

test('shared interaction Flight returns only cookie identity and capability IDs with private caching', async () => {
  const view = '10000000-0000-4000-8000-000000000001', token = '20000000-0000-4000-8000-000000000002';
  for (const [base, routeId] of [['/share/performance', 'shared-course-access-ja'], ['/en/share/performance', 'shared-course-access-en']]) {
    const url = `${base}/_access.rsc?_view=${view}&_request=${token}&_routes=${routeId}`;
    for (const cookie of ['', 'session=member', 'session=expired']) {
      const from = apiRequests.length;
      const response = await fetch(origin + url, { headers: cookie ? { Cookie: cookie } : {} });
      const body = await response.text();
      assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
      const root = JSON.parse(body.split('\n').find(line => line.startsWith('0:')).slice(2));
      const access = root.loaderData[routeId].access;
      assert.deepEqual(Object.keys(access).sort(), ['courseId', 'expiresAt', 'ok', 'request', 'slug', 'subject', 'view']);
      assert.equal(access.ok, true); assert.equal(access.slug, 'performance'); assert.equal(access.courseId, 42);
      assert.equal(access.view, view); assert.equal(access.request, token);
      assert.equal(access.subject, cookie === 'session=member' ? cookie : null);
      assert.equal(access.expiresAt, cookie === 'session=member' ? '2099-01-01T00:00:00Z' : null);
      assert.doesNotMatch(body, /must-not-be-serialized@example.test|"videos":|"transcript":|"account":|計測用の講義動画|LegacyApp/);
      assert.ok(root.matches.every(match => match.id !== '../../application-route'));
      // A previous failed request can finish its batched API call after its response.
      // Count only this renderer request, rather than unrelated late work.
      const reads = apiRequests.slice(from).filter(read => read.requestId === response.headers.get('X-Request-Id'));
      assert.equal(reads.length, 2); assert.equal(reads.filter(read => read.path === '/api/auth/get-session').length, 1);
      assert.equal(reads.filter(read => read.path === '/api/trpc/courses.shared').length, 1);
    }
    const revoked = await fetch(origin + url.replace('/performance/', '/revoked/'));
    assert.equal(revoked.status, 404); assert.doesNotMatch(await revoked.text(), /private share error|"subject":/);
    const unavailable = await fetch(origin + url, { headers: { Cookie: 'session=unavailable' } });
    assert.equal(unavailable.status, 503); assert.doesNotMatch(await unavailable.text(), /private upstream failure|"subject":/);
  }
});

test('shared main HTML and Flight render the public Server viewer with one capability read', async () => {
  for (const base of ['/share/performance', '/en/share/performance']) for (const suffix of ['', '.rsc']) {
    const response = await fetch(origin + base + suffix), body = await response.text();
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.match(body, /data-course-viewer/); assert.match(body, /計測用の講義動画/); assert.match(body, /share_slug=performance/);
    assert.doesNotMatch(body, /LegacyApp|must-not-be-serialized@example.test|"transcript":|"source_url":|"access_role":|Manage course|コースを管理/);
    if (!suffix) { assert.match(body, /role="tablist"/); assert.match(body, /data-chat-frame/); assert.match(body, /<video/); }
    const reads = apiRequests.filter(read => read.requestId === response.headers.get('X-Request-Id'));
    assert.deepEqual(reads.map(read => read.path), ['/api/trpc/courses.shared']);
  }
  for (const base of ['/share/revoked', '/en/share/revoked']) for (const suffix of ['', '.rsc']) {
    const response = await fetch(origin + base + suffix), body = await response.text();
    assert.equal(response.status, 404); assert.doesNotMatch(body, /private share error|計測用の講義動画|data-course-viewer|LegacyApp/);
    assert.match(body, new RegExp(base.startsWith('/en/') ? 'Back to home' : 'ホームに戻る'));
  }
});

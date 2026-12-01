import { requestScope } from './request-scope.server';

async function documentText(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing public document');
  const decoder = new TextDecoder();
  let text = '', size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return text + decoder.decode();
      size += chunk.value.byteLength;
      if (size > 1024 * 1024) { await reader.cancel(); throw new Error('Public document exceeds limit'); }
      text += decoder.decode(chunk.value, { stream: true });
    }
  } finally { reader.releaseLock(); }
}

/** Personalize only the masthead of a trusted static document; never cache identities. */
export async function personalizedPublicDocument() {
  const scope = requestScope();
  const headers = { 'Cache-Control': 'private, no-store', 'X-VideoQ-Release': scope.runtime.release, 'X-Request-Id': scope.requestId };
  try {
    const url = new URL(scope.request.url);
    if (url.pathname.endsWith('/')) return new Response(null, { status: 301, headers: { ...headers, Location: url.pathname.slice(0, -1) + url.search } });
    const asset = await scope.runtime.publicDocument?.(new Request(scope.request.url));
    if (!asset) throw new Error('Public document unavailable');
    if (!asset.ok) return new Response(asset.body, { status: asset.status, headers: { ...headers, 'Content-Type': asset.headers.get('Content-Type') ?? 'text/plain; charset=utf-8', ...(asset.headers.has('Location') ? { Location: asset.headers.get('Location')! } : {}) } });
    const template = await documentText(asset);
    let authenticated = false, admin = false, unavailable = false;
    try {
      authenticated = Boolean(await scope.session());
      if (authenticated) {
        try { admin = Boolean((await scope.rpc.account.me.query()).is_admin); }
        catch { unavailable = true; }
      }
    } catch { unavailable = true; }
    if (unavailable) console.error(JSON.stringify({ event: 'public_navigation_unavailable', release: scope.runtime.release, requestId: scope.requestId }));
    const path = url.pathname.replace(/^\/en(?=\/)/, '').replace(/\.html\/?$/, '').replace(/\/$/, '');
    const ssr = await import.meta.viteRsc.import<typeof import('./document-navigation.ssr')>('./document-navigation.ssr', { environment: 'ssr' });
    const rendered = await ssr.renderDocumentNavigation({ path, locale: scope.locale, search: url.search, authenticated, admin });
    const pattern = /<header class="site-header w-full">[\s\S]*?<\/header>/g;
    const replacement = rendered.match(pattern);
    if (replacement?.length !== 1 || [...template.matchAll(pattern)].length !== 1) throw new Error('Public masthead contract mismatch');
    const html = template.replace(pattern, () => replacement[0]);
    return new Response(scope.request.method === 'HEAD' ? null : html, { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', ...(unavailable ? { 'X-VideoQ-Navigation': 'unavailable' } : {}) } });
  } catch (error) {
    const status = error instanceof Response && [401, 403, 404].includes(error.status) ? error.status : 503;
    return new Response('Temporarily unavailable', { status, headers });
  }
}

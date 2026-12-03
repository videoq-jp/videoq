async function text(response, limit) {
  const reader = response.body?.getReader();
  if (!reader) throw Error('WEB_RELEASE_EMPTY_BODY');
  let bytes = 0;
  const chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) { await reader.cancel(); throw Error('WEB_RELEASE_BODY_LIMIT'); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString('utf8');
}

async function checkWebRelease(origin, expectedVersion, fetcher = fetch, profile = 'rsc') {
  if (!['spa', 'rsc', 'bridge-spa', 'recovery-spa'].includes(profile)) throw Error('EXPECTED_WEB_PROFILE_REQUIRED');
  if (typeof expectedVersion !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(expectedVersion)) throw Error('EXPECTED_WEB_VERSION_REQUIRED');
  const request = (path) => fetcher(new Request(new URL(path, origin), { redirect: 'error',
    headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(10000) }));
  const health = await request('/__health/web');
  if (health.status !== 200 || !health.headers.get('Cache-Control')?.includes('no-store')) throw Error('WEB_HEALTH_NOT_READY');
  const identity = JSON.parse(await text(health, 4096));
  if (identity.status !== 'ok' || identity.release !== expectedVersion) throw Error('WEB_VERSION_NOT_ACTIVE');
  if ((profile === 'rsc' && identity.profile !== undefined) || (profile !== 'rsc' && identity.profile !== profile)) throw Error('WEB_PROFILE_NOT_ACTIVE');
  const document = await request('/login');
  if (document.status !== 200 || !document.headers.get('Content-Type')?.includes('text/html') ||
    document.headers.get('X-VideoQ-Release') !== expectedVersion ||
    !document.headers.get('Cache-Control')?.includes('private, no-store')) throw Error('WEB_DOCUMENT_NOT_READY');
  if (profile !== 'rsc') {
    if (document.headers.get('X-VideoQ-Profile') !== profile) throw Error('WEB_PROFILE_NOT_ACTIVE');
    const policy = document.headers.get('Content-Security-Policy') ?? '';
    if (!policy.includes("script-src 'self'") || /'unsafe-inline'[^;]*;?/.test(policy.split(';').find(part => part.trim().startsWith('script-src')) ?? '') ||
        document.headers.get('X-Content-Type-Options') !== 'nosniff') throw Error('WEB_SPA_CSP_NOT_READY');
    const html = await text(document, 256 * 1024);
    if (!/<div id="root"><\/div>/.test(html) || /<script\b(?![^>]*\bsrc=)(?![^>]*type="application\/ld\+json")/i.test(html)) throw Error('WEB_SPA_SHELL_NOT_READY');
    const asset = html.match(/<script\b[^>]*src="(\/assets\/[^"?]+\.js)"/i)?.[1];
    if (!asset) throw Error('WEB_SPA_ASSET_MISSING');
    const js = await request(asset);
    if (js.status !== 200 || !/javascript/.test(js.headers.get('Content-Type') ?? '') || !js.headers.get('Cache-Control')?.includes('immutable')) throw Error('WEB_SPA_ASSET_NOT_READY');
    await text(js, 8 * 1024 * 1024);
    const oldFlight = await request('/login.rsc');
    if (oldFlight.status !== 404 || oldFlight.headers.get('Content-Type')?.startsWith('text/x-component') || !oldFlight.headers.get('Cache-Control')?.includes('no-store')) throw Error('WEB_SPA_FLIGHT_NOT_REJECTED');
    await text(oldFlight, 256 * 1024);
    return { release: expectedVersion, profile, htmlBytes: Buffer.byteLength(html), flightBytes: 0, staticIdentity: 'not observed on asset-first hits' };
  }
  const nonce = document.headers.get('Content-Security-Policy')?.match(/'nonce-([^']+)'/)?.[1];
  if (!nonce) throw Error('WEB_NONCE_MISSING');
  const html = await text(document, 256 * 1024);
  const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)];
  if (!scripts.length || scripts.some(([, attributes]) => !attributes.includes(`nonce="${nonce}"`))) throw Error('WEB_SCRIPT_NONCE_MISMATCH');
  const flight = await request('/login.rsc');
  if (flight.status !== 200 || !flight.headers.get('Content-Type')?.startsWith('text/x-component') ||
    flight.headers.get('X-VideoQ-Release') !== expectedVersion ||
    !flight.headers.get('Cache-Control')?.includes('private, no-store')) throw Error('WEB_FLIGHT_NOT_READY');
  const payload = await text(flight, 256 * 1024);
  if (!payload || /^\s*</.test(payload)) throw Error('WEB_FLIGHT_NOT_READY');
  return { release: expectedVersion, htmlBytes: Buffer.byteLength(html), flightBytes: Buffer.byteLength(payload) };
}

if (require.main === module) (async () => {
  const [origin, version, profile = 'rsc'] = process.argv.slice(2);
  let failure;
  for (let attempt = 0; attempt < 20; attempt++) {
    try { console.log(JSON.stringify(await checkWebRelease(origin, version, fetch, profile))); return; }
    catch (error) { failure = error; }
    if (attempt < 19) await new Promise((done) => setTimeout(done, 2000));
  }
  throw failure;
})().catch((error) => { console.error(error.message); process.exitCode = 1; });

module.exports = { checkWebRelease };

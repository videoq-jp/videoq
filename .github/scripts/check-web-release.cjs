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

async function checkWebRelease(origin, expectedVersion, fetcher = fetch) {
  if (typeof expectedVersion !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(expectedVersion)) throw Error('EXPECTED_WEB_VERSION_REQUIRED');
  const request = (path) => fetcher(new Request(new URL(path, origin), { redirect: 'error',
    headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(10000) }));
  const health = await request('/__health/web');
  if (health.status !== 200 || !health.headers.get('Cache-Control')?.includes('no-store')) throw Error('WEB_HEALTH_NOT_READY');
  const identity = JSON.parse(await text(health, 4096));
  if (identity.status !== 'ok' || identity.release !== expectedVersion) throw Error('WEB_VERSION_NOT_ACTIVE');
  const document = await request('/login');
  if (document.status !== 200 || !document.headers.get('Content-Type')?.includes('text/html') ||
    document.headers.get('X-VideoQ-Release') !== expectedVersion ||
    !document.headers.get('Cache-Control')?.includes('private, no-store')) throw Error('WEB_DOCUMENT_NOT_READY');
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
  const [origin, version] = process.argv.slice(2);
  let failure;
  for (let attempt = 0; attempt < 20; attempt++) {
    try { console.log(JSON.stringify(await checkWebRelease(origin, version))); return; }
    catch (error) { failure = error; }
    if (attempt < 19) await new Promise((done) => setTimeout(done, 2000));
  }
  throw failure;
})().catch((error) => { console.error(error.message); process.exitCode = 1; });

module.exports = { checkWebRelease };

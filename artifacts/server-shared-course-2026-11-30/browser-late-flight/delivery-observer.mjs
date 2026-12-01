import { appendFile } from 'node:fs/promises';
import { createRequestListener } from '@remix-run/node-fetch-server';

// Opt-in browser instrumentation. Clones real fetch responses without replacing
// their bytes, then records a digest only after the complete clone is consumed.
const script = `(() => {
  const original = window.fetch;
  window.fetch = async function(...args) {
    const response = await original.apply(this, args);
    const url = new URL(typeof args[0] === 'string' || args[0] instanceof URL ? String(args[0]) : args[0].url, location.href);
    if (url.pathname.endsWith('/_selection.rsc')) {
      const copy = response.clone();
      void (async () => {
        const body = await copy.arrayBuffer();
        const text = new TextDecoder().decode(body);
        const root = JSON.parse(text.split('\\n').find(line => line.startsWith('0:')).slice(2));
        const selection = Object.values(root.loaderData ?? {}).find(value => value?.selection)?.selection;
        const digest = await crypto.subtle.digest('SHA-256', body);
        const receipt = { kind: 'browser-flight-delivery', status: response.status, bytes: body.byteLength,
          requestedNonce: url.searchParams.get('_request'), deliveredNonce: selection?.request,
          deliveredView: selection?.view, deliveredVideoId: selection?.videoId,
          sha256: Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('') };
        await original('/__fixture/flight-delivery', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(receipt)});
      })().catch(error => original('/__fixture/flight-delivery', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'browser-flight-delivery-failed',name:error.name})}));
    }
    return response;
  };
})();`;

export function createDeliveryObserver(logPath) {
  const receiver = createRequestListener(async request => {
    const value = await request.json();
    await appendFile(logPath, JSON.stringify(value) + '\n');
    return Response.json({ recorded: true });
  });
  return (request, response) => {
    const url = new URL(request.url, 'http://fixture.localhost');
    if (url.pathname === '/__fixture/flight-observer.js') {
      response.setHeader('Content-Type', 'text/javascript'); response.end(script); return true;
    }
    if (url.pathname === '/__fixture/flight-delivery') { receiver(request, response); return true; }
    if (!/^\/(?:en\/)?share\/[^/.]+$/.test(url.pathname)) return false;
    const write = response.write.bind(response);
    const end = response.end.bind(response);
    let injected = false;
    const inject = chunk => {
      if (!injected && chunk != null && typeof chunk !== 'function') {
        const bytes = ArrayBuffer.isView(chunk) ? Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength) : Buffer.from(String(chunk));
        const index = bytes.indexOf('<head>');
        if (index !== -1) {
          injected = true;
          chunk = Buffer.concat([bytes.subarray(0, index + 6), Buffer.from('<script src="/__fixture/flight-observer.js"></script>'), bytes.subarray(index + 6)]);
        }
      }
      return chunk;
    };
    response.write = (chunk, ...args) => write(inject(chunk), ...args);
    response.end = (chunk, ...args) => end(inject(chunk), ...args);
    return false;
  };
}

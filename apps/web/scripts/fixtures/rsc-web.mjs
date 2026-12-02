import runtime from '../../worker/rsc.ts';

const heldFlights = new Map();

// Test-only control: keep the HTTP connection open while aborting an internal
// Request, so the separate local HTTP/1 disconnect limitation cannot mask it.
export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.pathname === '/__fixture/held-flight') {
      const record = heldFlights.get(url.searchParams.get('case'));
      if (!record) return Response.json(null, { status: 404 });
      if (request.method === 'POST') record.release();
      return Response.json({ phase: record.phase, bytes: record.bytes, status: record.status });
    }
    const hold = request.headers.get('X-VideoQ-Fixture-Hold');
    if (hold && /^[a-z0-9-]{1,32}$/.test(hold) && url.pathname.endsWith('.rsc')) {
      if (heldFlights.has(hold)) return new Response('Fixture case already used', { status: 409 });
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      const record = { phase: 'rendering', bytes: 0, status: null, release };
      heldFlights.set(hold, record);
      try {
        const response = await runtime.fetch(request, env, context);
        // Consume the complete real Flight stream before making it releasable.
        const body = await response.arrayBuffer();
        record.bytes = body.byteLength; record.status = response.status; record.phase = 'ready';
        // Keep a real timer pending: workerd otherwise rejects an externally
        // released in-memory promise as a request that can never respond.
        const timer = setTimeout(() => { record.phase = 'expired'; release(); }, 10000);
        try { await gate; } finally { clearTimeout(timer); }
        if (record.phase === 'expired') return new Response('Fixture hold expired', { status: 503 });
        record.phase = 'released';
        return new Response(body, response);
      } catch (error) { record.phase = 'failed'; throw error; }
    }
    // Model the API route that precedes the web Worker in production, so the
    // hydrated browser and the renderer use the same local Service Binding.
    if (url.pathname.startsWith('/api/')) return env.API.fetch(request, { signal: request.signal });
    if (url.pathname !== '/__fixture/abort-request') return runtime.fetch(request, env, context);
    const controller = new AbortController();
    const rendering = runtime.fetch(new Request(new URL('/videos', url), {
      headers: request.headers, signal: controller.signal,
    }), env, context);
    const reader = request.body.getReader();
    let control = '';
    try {
      while (control.length < 32 && !control.includes('abort')) {
        const { done, value } = await reader.read();
        if (done) break;
        control += new TextDecoder().decode(value);
      }
    } finally {
      controller.abort();
      await reader.cancel();
      reader.releaseLock();
    }
    return rendering;
  },
};

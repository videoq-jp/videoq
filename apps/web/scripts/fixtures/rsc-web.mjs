import runtime from '../../worker/rsc.ts';

// Test-only control: keep the HTTP connection open while aborting an internal
// Request, so the separate local HTTP/1 disconnect limitation cannot mask it.
export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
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

// Use through ego-browser nodejs with a managed Page. Does not launch a browser,
// clear profile data, choose accounts, or connect to production by default.
export async function measureJavascript(page, { baseUrl, path = '/', repetitions = 3, ready, interactions = [], fixtureTelemetry = false, resetFixture = false, navigationTimeoutMs = 15000, onSample }) {
  const base = new URL(baseUrl);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) throw new Error('Use a local preview, not a production analytics URL');
  const url = new URL(path, base);
  if (url.origin !== base.origin) throw new Error('Measurement path must stay on the local origin');
  url.searchParams.set('measurement', 'test');
  await page.cdp('Network.enable');
  await page.cdp('Performance.enable');
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.cdp('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750 });
  const { identifier } = await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__videoqJsProbe = { lcp: [], longTasks: [], events: [], errors: [] };
    window.addEventListener('error', event => window.__videoqJsProbe.errors.push(event.message));
    window.addEventListener('unhandledrejection', event => window.__videoqJsProbe.errors.push(String(event.reason)));
    for (const [type, key] of [['largest-contentful-paint', 'lcp'], ['longtask', 'longTasks'], ['event', 'events']]) {
      try { new PerformanceObserver(list => window.__videoqJsProbe[key].push(...list.getEntries().map(e => e.toJSON())))
        .observe({ type, buffered: true, durationThreshold: 16 }); } catch { /* unsupported timing is absent, not zero */ }
    }
  ` });
  const runs = [];
  const capture = async () => ({
    ...await page.evaluate(() => ({
      url: location.href, title: document.title, userAgent: navigator.userAgent, timeOrigin: performance.timeOrigin,
      navigation: performance.getEntriesByType('navigation').map(e => e.toJSON()),
      resources: performance.getEntriesByType('resource').map(e => ({ name: e.name, transferSize: e.transferSize,
        encodedBodySize: e.encodedBodySize, decodedBodySize: e.decodedBodySize, duration: e.duration,
        initiatorType: e.initiatorType, responseStatus: e.responseStatus, contentType: e.contentType ?? null })),
      paint: performance.getEntriesByType('paint').map(e => e.toJSON()), observers: window.__videoqJsProbe,
      marks: performance.getEntriesByType('mark').map(e => e.toJSON()),
      measures: performance.getEntriesByType('measure').map(e => e.toJSON()),
    })), metrics: (await page.cdp('Performance.getMetrics')).metrics,
  });
  const telemetry = async () => {
    if (!fixtureTelemetry) return [];
    const response = await fetch(new URL('/__fixture/requests', base));
    if (!response.ok) throw new Error('Fixture telemetry requested but unavailable');
    return (await response.json()).requests;
  };
  try {
    for (let repetition = 1; repetition <= repetitions; repetition++) {
      for (const cache of ['cold', 'warm']) {
        await page.cdp('Network.setCacheDisabled', { cacheDisabled: cache === 'cold' });
        if (cache === 'warm') {
          // A cache-disabled cold load may not populate the HTTP cache. Prime
          // explicitly with caching enabled before calling this a warm sample.
          await page.goto(url.href, { timeout: navigationTimeoutMs });
          if (ready) await ready(page);
        }
        let resetScript;
        if (resetFixture) {
          if (!fixtureTelemetry) throw new Error('Fixture reset requires explicit fixture telemetry');
          const response = await fetch(new URL('/__fixture/reset', base), { method: 'POST' });
          if (!response.ok) throw new Error('Fixture reset failed');
          // Only the two known synthetic identities/course selections on this
          // local fixture origin. Never clear profile cookies/cache/user state.
          const keys = ['videoq:conversations:v2:["visitor",42,"performance"]', 'videoq:conversations:v1:["performance-user",42,null]'];
          resetScript = (await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source:
            `if(location.origin===${JSON.stringify(base.origin)}){for(const key of ${JSON.stringify(keys)})localStorage.removeItem(key)}` })).identifier;
        }
        const requestOffset = (await telemetry()).length;
        try { await page.goto(url.href, { timeout: navigationTimeoutMs }); }
        finally { if (resetScript) await page.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: resetScript }); }
        await page.waitForSelector('h1');
        if (ready) await ready(page);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const data = await capture();
        const operations = [];
        for (const interaction of interactions) {
          const before = await capture();
          const started = performance.now();
          await interaction.run(page);
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const elapsedMs = performance.now() - started;
          const after = await capture();
          const sameDocument = before.timeOrigin === after.timeOrigin;
          const beforeMetrics = Object.fromEntries(before.metrics.map(metric => [metric.name, metric.value]));
          operations.push({ name: interaction.name, elapsedMs, sameDocument, url: after.url,
            metricDelta: sameDocument ? Object.fromEntries(after.metrics.filter(metric => ['ScriptDuration', 'V8CompileDuration', 'TaskDuration', 'LayoutDuration', 'RecalcStyleDuration'].includes(metric.name))
              .map(metric => [metric.name, metric.value - (beforeMetrics[metric.name] ?? 0)])) : null,
            after: { ...after, resources: sameDocument ? after.resources.slice(before.resources.length) : after.resources,
              observers: { ...after.observers,
                longTasks: sameDocument ? after.observers.longTasks.slice(before.observers.longTasks.length) : after.observers.longTasks,
                events: sameDocument ? after.observers.events.slice(before.observers.events.length) : after.observers.events } },
          });
        }
        const serverRequests = (await telemetry()).slice(requestOffset);
        if (serverRequests.some(entry => entry.status >= 400)) throw new Error(`Fixture navigation/operation failed: ${JSON.stringify(serverRequests.filter(entry => entry.status >= 400))}`);
        runs.push({ repetition, cache, ...data, operations, ...(fixtureTelemetry ? { serverRequests } : {}) });
        if (onSample) await onSample(runs.at(-1), runs);
      }
    }
    return { schemaVersion: 1, conditions: { navigationTimeoutMs, viewport: '390x844 @1', cpuSlowdown: 4,
      network: { latencyMs: 150, downloadBytesPerSecond: 200000, uploadBytesPerSecond: 93750 },
      cache: 'cold = cache disabled; warm = cache enabled unmeasured priming navigation followed by measured navigation; no profile-wide cache/storage clear. Optional fixture reset removes only synthetic conversation selections on the fixture origin.',
      scope: 'Local lab navigation + optional labeled interactions, after explicit readiness. Resource Timing includes HTML/CSS/JS and fetch (including RSC); timing is not production CWV. Last observed LCP candidate and Event Timing are not final field LCP/INP. CDP ScriptDuration/compile are not isolated hydration measurements. Operation elapsed includes automation overhead. Synthetic server process CPU includes overlapping requests and is not real API CPU.',
    }, runs };
  } finally {
    await page.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
    await page.cdp('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await page.cdp('Emulation.clearDeviceMetricsOverride');
  }
}

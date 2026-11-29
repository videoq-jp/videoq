// Use through ego-browser nodejs with a managed Page. Does not launch a browser,
// clear profile data, choose accounts, or connect to production by default.
export async function measureJavascript(page, { baseUrl, path = '/', repetitions = 3 }) {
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
    window.__videoqJsProbe = { lcp: [], longTasks: [], events: [] };
    for (const [type, key] of [['largest-contentful-paint', 'lcp'], ['longtask', 'longTasks'], ['event', 'events']]) {
      try { new PerformanceObserver(list => window.__videoqJsProbe[key].push(...list.getEntries().map(e => e.toJSON())))
        .observe({ type, buffered: true, durationThreshold: 16 }); } catch { /* unsupported timing is absent, not zero */ }
    }
  ` });
  const runs = [];
  try {
    for (let repetition = 1; repetition <= repetitions; repetition++) {
      for (const cache of ['cold', 'warm']) {
        await page.cdp('Network.setCacheDisabled', { cacheDisabled: cache === 'cold' });
        await page.goto(url.href);
        await page.waitForSelector('h1');
        const data = await page.evaluate(() => ({
          url: location.href, title: document.title, userAgent: navigator.userAgent,
          navigation: performance.getEntriesByType('navigation').map(e => e.toJSON()),
          resources: performance.getEntriesByType('resource').map(e => ({ name: e.name, transferSize: e.transferSize,
            encodedBodySize: e.encodedBodySize, decodedBodySize: e.decodedBodySize, duration: e.duration,
            initiatorType: e.initiatorType, responseStatus: e.responseStatus })),
          paint: performance.getEntriesByType('paint').map(e => e.toJSON()), observers: window.__videoqJsProbe,
        }));
        runs.push({ repetition, cache, ...data, metrics: (await page.cdp('Performance.getMetrics')).metrics });
      }
    }
    return { schemaVersion: 1, conditions: { viewport: '390x844 @1', cpuSlowdown: 4,
      network: { latencyMs: 150, downloadBytesPerSecond: 200000, uploadBytesPerSecond: 93750 },
      cache: 'cold = cache disabled; warm = cache enabled subsequent navigation; no profile cache/storage clear',
      scope: 'Local lab navigation. Record API/fixture state separately. Resource Timing includes HTML/CSS/JS and fetch (including RSC); timing is not production CWV. Last observed LCP candidate and Event Timing are not final field LCP/INP. CDP ScriptDuration/compile are not isolated hydration measurements. API CPU needs separate server telemetry.',
    }, runs };
  } finally {
    await page.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
    await page.cdp('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await page.cdp('Emulation.clearDeviceMetricsOverride');
  }
}

import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
export const directory = fileURLToPath(new URL('.', import.meta.url));
export async function setup(page, { neutralizeVsc = false } = {}) {
  await mkdir(directory, { recursive: true });
  await page.cdp('Network.enable');
  await page.cdp('Performance.enable');
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.cdp('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750 });
  return page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    if (location.hostname === '127.0.0.1') {
      for (const owner of ['visitor','member','admin','performance-user']) for (const version of ['v1','v2'])
        localStorage.removeItem('videoq:conversations:' + version + ':' + JSON.stringify([owner,42,'performance']));
    }
    window.__videoqPerf = { errors: [], longTasks: [], lcp: [], vsc: [], neutralizeVsc: ${neutralizeVsc} };
    new MutationObserver(entries => {
      for (const entry of entries) for (const node of entry.addedNodes) {
        if (node.nodeType !== 1) continue;
        for (const foreign of [ ...(node.matches('vsc-controller') ? [node] : []), ...node.querySelectorAll('vsc-controller') ]) {
          window.__videoqPerf.vsc.push({time:performance.now(),action:${neutralizeVsc}?'removed':'observed'});
          if (${neutralizeVsc}) foreign.remove();
        }
      }
    }).observe(document,{childList:true,subtree:true});
    addEventListener('error', e => { window.__videoqPerf.errors.push(e.message); window.__videoqPerf.foreignAtError = !!document.querySelector('vsc-controller'); });
    addEventListener('unhandledrejection', e => window.__videoqPerf.errors.push(String(e.reason)));
    for (const [type, key] of [['longtask','longTasks'],['largest-contentful-paint','lcp']]) {
      try { new PerformanceObserver(list => window.__videoqPerf[key].push(...list.getEntries().map(e=>e.toJSON()))).observe({type,buffered:true}); } catch {}
    }
  ` });
}
export async function capture(page, label, repetition, phase) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const data = await page.evaluate(() => ({
    url: location.href, userAgent: navigator.userAgent, timeOrigin: performance.timeOrigin,
    navigation: performance.getEntriesByType('navigation').map(e => e.toJSON()),
    resources: performance.getEntriesByType('resource').map(e => e.toJSON()),
    paint: performance.getEntriesByType('paint').map(e=>e.toJSON()), probe: window.__videoqPerf,
    question: document.querySelector('input[aria-label="Type a message..."]')?.value,
    answerVisible: document.body.innerText.includes('計測用の回答です。'),
    hasMath: !!document.querySelector('.katex'),
    hasCitation: !!document.querySelector('button[title="計測用の講義動画 00:00:00,100"]'),
    storageKeys: Object.keys(localStorage).filter(key=>key.startsWith('videoq:conversations:')),
    observerCloneScript: !!document.querySelector('script[src="/__fixture/flight-observer.js"]'),
  }));
  data.metrics = (await page.cdp('Performance.getMetrics')).metrics;
  data.label = label; data.repetition = repetition; data.phase = phase;
  await writeFile(`${directory}/${label}-${repetition}-${phase}.json`, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return { label, repetition, phase, resources: data.resources.length, errors: data.probe?.errors,
    answerVisible: data.answerVisible, hasMath: data.hasMath, hasCitation: data.hasCitation, observerCloneScript: data.observerCloneScript };
}
export async function start(page, label, repetition) {
  const port = label.endsWith('baseline') ? 56920 : 56919;
  await page.goto(`http://127.0.0.1:${port}/en/share/performance`, { timeout: 60000 });
  await page.waitForFunction(() => {
    const input = document.querySelector('input[aria-label="Type a message..."]');
    return document.querySelector('h1')?.textContent === '計測用の講座' && input && !input.disabled
      && Object.keys(input).some(key => key.startsWith('__reactFiber'));
  }, undefined, { timeout: 60000 });
  return capture(page, label, repetition, 'initial');
}
export async function after(page, label, repetition) {
  await page.waitForFunction(() => document.body.innerText.includes('計測用の回答です。') && !!document.querySelector('.katex') && !document.querySelector('input[aria-label="Type a message..."]')?.disabled);
  return capture(page, label, repetition, 'answer');
}
export async function cleanup(page, identifier) {
  await page.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  await page.cdp('Network.setCacheDisabled', { cacheDisabled: false });
  await page.cdp('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await page.cdp('Emulation.clearDeviceMetricsOverride');
}
export async function run(page, label, repetition, options) {
  const { identifier } = await setup(page, options);
  try {
    console.log(await start(page, label, repetition));
    console.log(await capture(page, label, repetition, 'before-action'));
    await page.fill('input[aria-label="Type a message..."]', '固定計測の質問');
    await page.press('input[aria-label="Type a message..."]', 'Enter');
    console.log(await after(page, label, repetition));
  } finally { await cleanup(page, identifier); }
}

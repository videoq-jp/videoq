import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
export const directory = fileURLToPath(new URL('.', import.meta.url));
export async function install(page, label) {
  await mkdir(directory, { recursive: true });
  await page.evaluate(label => {
    window.__qaResize = { label, id: crypto.randomUUID(), timeOrigin: performance.timeOrigin, events: [], initialWidth: innerWidth, initialHeight: innerHeight };
    for (const type of ['resize', 'pagehide', 'pageshow', 'visibilitychange', 'focus', 'blur']) addEventListener(type, e => {
      window.__qaResize.events.push({ type, width: innerWidth, height: innerHeight, hidden: document.hidden, persisted: e.persisted, time: performance.now() });
    });
  }, label);
}
export async function capture(page, label, phase) {
  const value = await page.evaluate(() => ({ probe: window.__qaResize, timeOrigin: performance.timeOrigin, width: innerWidth, height: innerHeight,
    url: location.href, navigation: performance.getEntriesByType('navigation').map(e => e.toJSON()),
    fields: [...document.querySelectorAll('input,textarea')].map(e => ({ label: e.getAttribute('aria-label'), placeholder: e.getAttribute('placeholder'), value: e.value, visible: !!e.getClientRects().length })),
    tabs: [...document.querySelectorAll('[role=tab]')].map(e => ({ text: e.textContent, selected: e.getAttribute('aria-selected') })),
    resources: performance.getEntriesByType('resource').filter(e => e.name.includes('/api/') || e.name.includes('.rsc')).map(e => e.toJSON()),
  }));
  await writeFile(`${directory}/${label}-${phase}.json`, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log({ label, phase, probe: value.probe, timeOrigin: value.timeOrigin, width: value.width, fields: value.fields, tabs: value.tabs });
}

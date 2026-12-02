import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
export const directory = fileURLToPath(new URL('.', import.meta.url));
export async function install(page) {
  await page.evaluate(() => {
    window.__qaResize = { id: crypto.randomUUID(), timeOrigin: performance.timeOrigin, events: [] };
    for (const type of ['resize', 'pagehide', 'pageshow', 'visibilitychange', 'focus', 'blur']) addEventListener(type, e => {
      window.__qaResize.events.push({ type, width: innerWidth, height: innerHeight, hidden: document.hidden, persisted: e.persisted, time: performance.now() });
    });
  });
}
export async function capture(page, phase) {
  const value = await page.evaluate(() => ({ probe: window.__qaResize, timeOrigin: performance.timeOrigin, width: innerWidth, height: innerHeight, url: location.href,
    fields: [...document.querySelectorAll('input,textarea')].map(e => ({ tag: e.tagName, value: e.value, disabled: e.disabled, visible: !!e.getClientRects().length })),
    forms: document.querySelectorAll('form').length,
    headings: [...document.querySelectorAll('h1,h2,h3')].map(e => e.textContent),
    tabs: [...document.querySelectorAll('[role=tab]')].map(e => ({ text: e.textContent, selected: e.getAttribute('aria-selected') })),
    resources: performance.getEntriesByType('resource').filter(e => e.name.includes('/api/') || e.name.includes('.rsc')).map(e => e.toJSON()),
  }));
  await writeFile(`${directory}/${phase}.json`, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log({ phase, ...value, resources: value.resources.length });
}

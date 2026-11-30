import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { assetRecoveryScript as buildScript } from '../src/server/asset-recovery.ts';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/server/asset-recovery.browser.js', import.meta.url), 'utf8');
const assetRecoveryScript = (version, locale) => buildScript(version, locale, source);

function browser({ previous = null, disabled = false, locale = 'en', version = 'release-b' } = {}) {
  let stored = JSON.stringify(previous);
  let reloads = 0;
  const notices = [];
  const events = new Map();
  const root = { append: (node) => notices.push(node) };
  const recover = runInNewContext(assetRecoveryScript(version, locale), {
    window: { addEventListener: (name, callback) => events.set(name, callback) },
    sessionStorage: {
      getItem: () => { if (disabled) throw new Error('storage disabled'); return stored; },
      setItem: (_key, value) => { stored = value; },
    },
    location: { reload: () => { reloads++; } },
    document: {
      body: root, documentElement: root,
      getElementById: (id) => notices.find((notice) => notice.id === id),
      createElement: (tag) => ({ tag, children: [], setAttribute() {},
        append(node) { this.children.push(node); }, addEventListener(name, callback) { this[name] = callback; } }),
    },
  });
  return { recover, events, notices, reloads: () => reloads, stored: () => JSON.parse(stored) };
}

test('bootstrap failure reloads once and records a bounded per-release attempt', () => {
  const state = browser();
  state.recover(); state.recover();
  assert.equal(state.reloads(), 1);
  assert.equal(state.stored().version, 'release-b');
  assert.equal(state.stored().attempts, 1);
});

test('Vite lazy-asset failures use the same recovery path', () => {
  const state = browser();
  let prevented = false;
  state.events.get('vite:preloadError')({ preventDefault: () => { prevented = true; } });
  assert.ok(prevented);
  assert.equal(state.reloads(), 1);
});

test('repeated failures stop reloading and offer an accessible manual retry', () => {
  const state = browser({ previous: { version: 'release-b', time: Date.now(), attempts: 2 } });
  state.recover(); state.recover();
  assert.equal(state.reloads(), 0);
  assert.equal(state.notices.length, 1);
  assert.match(state.notices[0].textContent, /could not finish/);
  state.notices[0].children[0].click();
  assert.equal(state.reloads(), 1);
});

test('disabled session storage never causes an automatic reload loop', () => {
  const state = browser({ disabled: true, locale: 'ja' });
  state.recover();
  assert.equal(state.reloads(), 0);
  assert.match(state.notices[0].textContent, /読み込み/);
});

test('another release or an expired recovery window can try again', () => {
  for (const previous of [{ version: 'release-a', time: Date.now(), attempts: 2 },
    { version: 'release-b', time: Date.now() - 61000, attempts: 2 }]) {
    const state = browser({ previous });
    state.recover();
    assert.equal(state.reloads(), 1);
    assert.equal(state.stored().attempts, 1);
  }
});

test('serialized bootstrap data cannot close its HTML script element', () => {
  const version = '</script><script>invalid</script>';
  const script = assetRecoveryScript(version, 'en');
  assert.ok(!script.includes('</script>'));
  const state = browser({ version });
  state.recover();
  assert.equal(state.stored().version, version);
});

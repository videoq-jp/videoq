import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlJavascript } from './javascript-budget.mjs';
import { isStaticPublicDocument, publicDocumentTemplate } from './public-document.mjs';

test('display documents exclude pricing, interactive demo and authenticated routes', () => {
  for (const path of ['/guides', '/guides/course-questions', '/terms', '/privacy', '/refund', '/legal']) {
    assert.equal(isStaticPublicDocument(path), true, path);
  }
  for (const path of ['/', '/pricing', '/try', '/library', '/login']) {
    assert.equal(isStaticPublicDocument(path), false, path);
  }
});

test('static template removes all SPA scripts and preload roots but preserves CSS and metadata', () => {
  const output = publicDocumentTemplate(`<!doctype html><html><head>
    <title>Guide</title><SCRIPT src="/app.js"></SCRIPT><script type="module">import('/entry.js')</script>
    <link rel="modulepreload" href="/router.js"><link rel="preload" as="script" href="/query.js">
    <link rel="stylesheet" href="/styles.css"><link rel="preload" as="font" href="/font.woff2">
    </head><body><div id="root"></div></body></html>`);
  assert.deepEqual(htmlJavascript(output), []);
  assert.ok(output.includes('<div id="root"></div>'));
  assert.ok(output.includes('/styles.css'));
  assert.ok(output.includes('/font.woff2'));
  assert.ok(output.includes('<title>Guide</title>'));
});


test('static metadata is localized before any runtime or browser code runs', () => {
  const output = publicDocumentTemplate('<html lang="ja"><head><title>Old</title><meta name="description" content="old"><meta property="og:locale" content="ja_JP"><link rel="canonical" href="https://videoq.jp/"><link rel="alternate" hreflang="en" href="https://videoq.jp/en/"></head><body></body></html>', {
    title: 'Terms & conditions', description: 'English terms', locale: 'en',
    canonical: 'https://videoq.jp/en/terms', alternates: [{ lang: 'en', href: 'https://videoq.jp/en/terms' }],
  });
  assert.ok(output.includes('<html lang="en">'));
  assert.ok(output.includes('<title>Terms &amp; conditions</title>'));
  assert.ok(output.includes('content="English terms"'));
  assert.ok(output.includes('content="en_US"'));
  assert.ok(output.includes('rel="canonical" href="https://videoq.jp/en/terms"'));
  assert.ok(output.includes('hreflang="en" href="https://videoq.jp/en/terms"'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlJavascript } from './javascript-budget.mjs';
import { isStaticPublicDocument, publicDocumentTemplate, prerenderDocument } from './public-document.mjs';

test('display documents include pricing and exclude the interactive demo and authenticated routes', () => {
  for (const path of ['/', '/pricing', '/guides', '/guides/course-questions', '/terms', '/privacy', '/refund', '/legal']) {
    assert.equal(isStaticPublicDocument(path), true, path);
  }
  for (const path of ['/try', '/library', '/login']) {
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

test('prerendering retains page navigation and media fallbacks instead of the old template fallback', () => {
  const template = '<body><div id="root"></div><noscript>old multilingual landing fallback</noscript></body>';
  const body = '<h1>Guide $&</h1><noscript><nav>localized links</nav></noscript><noscript><a href="/demo.mp4">Play video</a></noscript>';
  const html = prerenderDocument(template, body);
  assert.ok(html.includes(body));
  assert.ok(!html.includes('old multilingual landing fallback'));
  assert.equal((html.match(/<noscript>/g) ?? []).length, 2);
  assert.ok(prerenderDocument(template, body, true).includes(`<!--videoq:pricing-->${body}<!--/videoq:pricing-->`));
});

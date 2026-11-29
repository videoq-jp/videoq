import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storageOrigins, extendStoragePolicy, hasSessionCookie, isPersonalizablePublicDocument } from './runtime-security.mjs';

test('storage origins extend media policies without weakening nonce script policy', () => {
  const origins = storageOrigins('https://s3.example.test:9443 http://127.0.0.1:9000');
  const policy = extendStoragePolicy("default-src 'self'; script-src 'self' 'nonce-test'; media-src 'self'; connect-src 'self'; img-src 'self'", origins);
  assert.match(policy, /script-src 'self' 'nonce-test';/);
  for (const directive of ['media', 'connect', 'img']) assert.ok(policy.includes(`${directive}-src 'self' ${origins.join(' ')}`));
  for (const value of ['*', 'data:', 'https://s3.test/path', 'https://user:pass@s3.test', 'https://s3.test; injected', 'https://s3.test:99999']) {
    assert.throws(() => storageOrigins(value));
  }
});

test('only actual Better Auth session cookie names select a private home', () => {
  for (const value of ['better-auth.session_token=token', '__Secure-better-auth.session_token=token', 'lang=en; better-auth-session_token=token']) assert.equal(hasSessionCookie(value), true);
  for (const value of [null, '', 'lang=en', 'tracking=better-auth.session_token=token', 'not-better-auth.session_token=token']) assert.equal(hasSessionCookie(value), false);
});

test('public masthead routing never selects assets or private routes', () => {
  for (const path of ['/guides', '/en/guides/online-course-questions', '/terms', '/en/privacy.html', '/legal/']) assert.equal(isPersonalizablePublicDocument(path), true, path);
  for (const path of ['/', '/en/', '/videos', '/pricing', '/assets/terms.js', '/guides/example/extra', '/guides/example.js', '/api/guides']) assert.equal(isPersonalizablePublicDocument(path), false, path);
});

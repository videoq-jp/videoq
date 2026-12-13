import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareExceptions } from './a11y-exceptions.mjs';

const entry = { file: 'src/A.stories.tsx', count: 1, reason: 'contrast in third-party chart', issue: 2034 };

test('accepts opt-outs that match the recorded list', () => {
  assert.deepEqual(compareExceptions({ 'src/A.stories.tsx': 1 }, [entry]), []);
});

test('fails on an unlisted opt-out', () => {
  assert.match(compareExceptions({ 'src/B.stories.tsx': 1 }, [])[0], /unlisted/);
});

test('fails when a file adds opt-outs beyond its recorded count', () => {
  assert.match(compareExceptions({ 'src/A.stories.tsx': 2 }, [entry])[0], /exceed/);
});

test('requires lowering the count once violations are fixed', () => {
  assert.match(compareExceptions({}, [entry])[0], /remove the entry/);
});

test('requires a reason and an issue', () => {
  assert.match(compareExceptions({ 'src/A.stories.tsx': 1 }, [{ ...entry, reason: '' }])[0], /reason/);
});

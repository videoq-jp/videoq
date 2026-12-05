import { expect, it } from 'vitest';
import { descriptionAppendix, validateYoutubeDescription, MAX_DESCRIPTION_CHARACTERS } from '../src/domain/media/youtube-description';

it('preserves source text including Unicode, newlines, chapters and links', () => {
  const text = '講義 😀\n00:00 はじめに\n参考 https://example.test/a?q=1&b=2\n<script>alert(1)</script>';
  expect(validateYoutubeDescription(text)).toBe(text);
  expect(descriptionAppendix('abcdefghijk', text)).toContain(text);
});
it('distinguishes empty metadata from invalid or oversized content without truncating', () => {
  expect(validateYoutubeDescription('')).toBe('');
  for (const value of [null, {}, 'bad\u0000value', '\ud800', 'x'.repeat(MAX_DESCRIPTION_CHARACTERS + 1)]) {
    expect(() => validateYoutubeDescription(value)).toThrow();
  }
  expect(validateYoutubeDescription('😀'.repeat(MAX_DESCRIPTION_CHARACTERS))).toHaveLength(MAX_DESCRIPTION_CHARACTERS * 2);
});
it('only constructs source references from a validated video identity', () => {
  expect(() => descriptionAppendix('https://attacker.test', 'description')).toThrow();
});

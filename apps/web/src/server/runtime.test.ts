import { describe, expect, it } from 'vitest';
import { documentPathname, requestLocale, unlocalizedPath } from './runtime';

describe('server URL identity', () => {
  it.each([
    ['https://web.example.test/en/videos?next=/ja/', 'en'],
    ['https://web.example.test/%65n/videos', 'en'],
    ['https://web.example.test/ja/videos', 'ja'],
    ['https://web.example.test/english/videos', 'ja'],
    ['https://web.example.test/%ZZ/videos', 'ja'],
    ['not an absolute URL', 'ja'],
  ] as const)('resolves only an exact locale prefix in %s', (url, locale) => {
    expect(requestLocale(url)).toBe(locale);
  });

  it.each([
    ['/', '/'], ['/en', '/'], ['/en/', '/'], ['/ja', '/'],
    ['/_.rsc', '/'], ['/en/_.rsc', '/'], ['/%65n/_.rsc', '/'],
    ['/en/share/%5f.rsc', '/share/%5f'],
    ['/en/share/revoked/_.rsc', '/share/revoked'],
    ['/en/videos.rsc?query=1#section', '/videos'],
    ['/ja/share/course.rsc', '/share/course'],
    ['/english/videos', '/english/videos'],
    ['/videos/%63ourses', '/videos/%63ourses'],
    ['/%65n/videos/%63ourses.rsc', '/videos/%63ourses'],
    ['/%6aa/videos', '/videos'],
    ['/%ZZ/videos', '/%ZZ/videos'],
    ['/en%2Fprivate/videos', '/en%2Fprivate/videos'],
  ])('removes the locale and Flight suffix while preserving path encoding: %s', (path, expected) => {
    expect(unlocalizedPath(`https://web.example.test${path}`)).toBe(expected);
  });

  it('keeps the locale and resource encoding in the document return path', () => {
    expect(documentPathname('https://web.example.test/en/videos/_.rsc?query=1')).toBe('/en/videos');
    expect(documentPathname('https://web.example.test/en/share/%5f.rsc')).toBe('/en/share/%5f');
  });
});

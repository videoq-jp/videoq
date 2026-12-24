import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// workerd throws on `redirect: "error"` unless the fetch_redirect_error compatibility flag is
// set, and the throw happens before any request is sent (#2176). Production code refuses
// redirects with `redirect: "manual"` and treats a 3xx response as a failure instead.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

it('does not use redirect: "error" in Worker code', () => {
  const offenders = files(join(__dirname, '../src'))
    .filter(path => /redirect\s*:\s*['"]error['"]/.test(readFileSync(path, 'utf8')));
  expect(offenders).toEqual([]);
});

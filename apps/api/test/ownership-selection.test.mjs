import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { selectControls } from '../scripts/ownership/select-controls.mjs';
import { mapWithConcurrency } from '../scripts/ownership/concurrency.mjs';

const catalog = { controls: [
  { id: 'ts-01', owner: 'packages/domain/src/a.ts', consumer: 'apps/api/src/a.ts', tests: ['test/a.test.ts'] },
  { id: 'ts-02', owner: 'packages/domain/src/b.ts', consumer: 'apps/api/src/b.ts', tests: ['test/b.test.ts'] },
], pythonControls: [
  { id: 'py-01', owner: 'apps/worker/worker_python/domain/c.py', consumer: 'apps/worker/worker_python/c.py', tests: ['tests/test_c.py'] },
] };

describe('ownership control selection', () => {
  it('selects nothing for unrelated changes', () => {
    expect(selectControls(catalog, ['apps/web/src/page.tsx', ''])).toMatchObject({ full: false, typescript: [], python: [] });
  });
  it('selects controls by consumer, owner or test', () => {
    expect(selectControls(catalog, ['apps/api/src/a.ts']).typescript).toEqual(['ts-01']);
    expect(selectControls(catalog, ['packages/domain/src/b.ts']).typescript).toEqual(['ts-02']);
    expect(selectControls(catalog, ['apps/api/test/a.test.ts', 'apps/worker/tests/test_c.py'])).toMatchObject({ typescript: ['ts-01'], python: ['py-01'] });
  });
  it.each(['apps/api/scripts/ownership/result.mjs', 'apps/api/vitest.ownership.config.ts', 'docs/architecture/ownership-behavioral-controls.json',
    'apps/worker/scripts/ownership_controls.py', 'package-lock.json'])('runs the full catalog when %s changes', file => {
    expect(selectControls(catalog, [file])).toMatchObject({ full: true, typescript: ['ts-01', 'ts-02'], python: ['py-01'] });
  });
  it('references only files that exist in the real catalog', () => {
    const real = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../docs/architecture/ownership-behavioral-controls.json'), 'utf8'));
    expect(selectControls(real, ['docs/architecture/ownership-behavioral-controls.json']).typescript).toHaveLength(real.controls.length);
  });
});

describe('mapWithConcurrency', () => {
  it('bounds in-flight tasks and runs every item', async () => {
    let active = 0, peak = 0; const seen = [];
    await mapWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async item => {
      peak = Math.max(peak, ++active); await new Promise(r => setTimeout(r, 5 * (8 - item))); seen.push(item); active--;
    });
    expect(peak).toBe(3); expect(seen.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('finishes remaining items then rethrows the first failure', async () => {
    const seen = [];
    await expect(mapWithConcurrency([1, 2, 3], 1, async item => { seen.push(item); if (item === 1) throw new Error('x'); })).rejects.toThrow('x');
    expect(seen).toEqual([1, 2, 3]);
  });
});

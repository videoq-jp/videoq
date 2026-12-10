import { expect, it } from 'vitest';
import { readOptionalSecret } from '../src/lib/secret-binding';

it('accepts strings and Secrets Store bindings and never throws', async () => {
  expect(await readOptionalSecret(' value ')).toBe('value');
  expect(await readOptionalSecret('  ')).toBeUndefined();
  expect(await readOptionalSecret(undefined)).toBeUndefined();
  expect(await readOptionalSecret({ get: async () => ' stored ' })).toBe('stored');
  expect(await readOptionalSecret({ get: async () => '' })).toBeUndefined();
  expect(await readOptionalSecret({ get: () => Promise.reject(new Error('not found')) })).toBeUndefined();
  expect(await readOptionalSecret({ get: () => { throw new Error('sync failure'); } })).toBeUndefined();
});

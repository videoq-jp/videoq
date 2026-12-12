import { vi } from 'vitest';

/**
 * vitest.setup.ts fails a test on any console.error. Call this in a test whose
 * code path is expected to log an error; the returned spy can assert the log.
 */
export function expectConsoleError() {
  return vi.spyOn(console, 'error').mockImplementation(() => {});
}

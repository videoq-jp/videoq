import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react-swc';
import path from 'node:path';

/**
 * Shared base for the unit projects in vitest.config.ts. The environment is
 * chosen by file name: `*.test.ts` runs in node, `*.test.tsx` runs in jsdom.
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Storybook and unit tests share one set of contract-typed fixtures.
      '@fixtures': path.resolve(import.meta.dirname, './.storybook/fixtures'),
      '@sb': path.resolve(import.meta.dirname, './.storybook'),
      '@web': path.resolve(import.meta.dirname, '.'),
      '@demo-video': path.resolve(import.meta.dirname, '../demo-video'),
      '@packages': path.resolve(import.meta.dirname, '../../packages'),
      '@test': path.resolve(import.meta.dirname, './test'),
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    // Playwright scenario tests run with `npm run test:e2e`, not Vitest.
    exclude: [...configDefaults.exclude, 'e2e/**'],
    globals: true,
    env: { VITE_USE_S3_STORAGE: 'false' },
  },
});

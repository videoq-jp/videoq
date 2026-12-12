import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // @storybook/addon-vitest discovers this workspace; unit tests keep their own setup.
    projects: [
      // `*.test.ts` must not need a DOM; ESLint enforces the naming.
      {
        extends: './vitest.unit.config.ts',
        test: {
          name: 'unit:node',
          include: ['src/**/*.test.ts', 'test/**/*.test.ts', 'scripts/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        extends: './vitest.unit.config.ts',
        test: {
          name: 'unit:dom',
          include: ['src/**/*.test.tsx', 'test/**/*.test.tsx'],
          environment: 'jsdom',
          setupFiles: ['./vitest.setup.ts'],
          css: true,
        },
      },
      './vitest.storybook.config.ts',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      // List every source file, so a page or module no test imports shows as 0%
      // instead of silently dropping out of the report (and out of thresholds).
      include: ['src/**/*.{ts,tsx}', 'scripts/**/*.{js,mjs,ts}', 'test/**/*.ts'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/__tests__/**',
        'node_modules/',
        '**/*.d.ts',
        '**/*.config.*',
        '**/coverage/**',
        '**/dist/**',
        '**/*.stories.*',
        '**/.storybook/**',
        '**/storybook-static/**',
        'vitest.*.ts',
        // These run in workerd via test:worker in the required frontend-build
        // job, not in the browser's jsdom/V8 process that produces this report.
        'worker/**',
        'scripts/test-worker.mjs',
        // Synthetic Service Binding/renderer fixtures are exercised by Node and
        // workerd, and are not shipped application code (like stories above).
        'scripts/fixtures/**',
        '**/.wrangler/**',
      ],
      // Floors are the values measured when pages joined the report (2026-12).
      // Raise them with coverage; do not lower them to land a change.
      thresholds: {
        branches: 71,
        functions: 74,
        lines: 73,
        statements: 69,
        'src/pages/**': { branches: 83, functions: 79, lines: 87, statements: 84 },
        'src/lib/api.ts': { branches: 54, functions: 71, lines: 80, statements: 78 },
        'src/lib/trpc.ts': { branches: 96, functions: 94, lines: 97, statements: 97 },
        'src/lib/videoCompression.ts': { branches: 58, functions: 80, lines: 92, statements: 79 },
        'src/lib/multipartUpload.ts': { branches: 72, functions: 87, lines: 100, statements: 86 },
        'src/hooks/useChatConversations.ts': { branches: 78, functions: 97, lines: 84, statements: 83 },
        'src/hooks/useChatMessages.ts': { branches: 85, functions: 100, lines: 98, statements: 94 },
        'src/hooks/useVideoUpload.ts': { branches: 78, functions: 100, lines: 94, statements: 93 },
        'src/components/video/detail/VideoDetailView.tsx': { branches: 80, functions: 50, lines: 60, statements: 60 },
      },
    },
  },
})

import reactRefresh from 'eslint-plugin-react-refresh'
import { workspaceConfig } from '../../eslint.shared.mjs'
import { defineConfig, globalIgnores } from 'eslint/config'

// A response body is untrusted input: parse it with a schema instead of asserting its type.
const uncheckedJsonCasts = [
  'TSAsExpression:not([typeAnnotation.type="TSUnknownKeyword"]) > AwaitExpression > CallExpression[callee.property.name="json"]',
  'TSAsExpression:not([typeAnnotation.type="TSUnknownKeyword"]) > CallExpression[callee.property.name="json"]',
].map(selector => ({ selector, message: 'Do not cast response.json(); receive it as unknown and validate it with a schema.' }))

export default defineConfig([
  ...workspaceConfig({ react: true, tsconfigRootDir: import.meta.dirname, project: ['./worker/tsconfig.json', './tsconfig.eslint.json'] }),
  globalIgnores(['dist', 'build', 'coverage', 'storybook-static', 'test-results', '**/.wrangler/**', 'worker/env.d.ts', '.storybook/public/mockServiceWorker.js']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      reactRefresh.configs.vite,
    ],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/App.tsx', 'src/entry-public-document.tsx', 'src/components/layout/**', '**/__tests__/**', '**/*.test.*', '**/*.spec.*', '**/*.stories.*'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/AppNav', '**/AppNav.*', '**/AppFooter', '**/AppFooter.*', '**/AppPageShell', '**/AppPageShell.*', '**/AuthLayout', '**/AuthLayout.*', '**/AuthPageFooter', '**/AuthPageFooter.*', '**/AppRouteLayout', '**/AppRouteLayout.*', '**/RouteContent', '**/RouteContent.*'],
          message: 'Layouts belong to parent routes in App.tsx. Pages must render content only so loading and errors cannot remove navigation.',
        }],
      }],
    },
  },
  {
    // hooks and lib sit below components: they must not import UI modules (data flows up via hooks).
    files: ['src/hooks/**/*.{ts,tsx}', 'src/lib/**/*.{ts,tsx}'],
    ignores: ['**/__tests__/**', '**/*.test.*', '**/*.spec.*', '**/*.stories.*'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['**/AppNav', '**/AppNav.*', '**/AppFooter', '**/AppFooter.*', '**/AppPageShell', '**/AppPageShell.*', '**/AuthLayout', '**/AuthLayout.*', '**/AuthPageFooter', '**/AuthPageFooter.*', '**/AppRouteLayout', '**/AppRouteLayout.*', '**/RouteContent', '**/RouteContent.*'],
          message: 'Layouts belong to parent routes in App.tsx. Pages must render content only so loading and errors cannot remove navigation.',
        }, {
          group: ['@/components', '@/components/**', '**/components', '**/components/**'],
          message: 'hooks and lib must not depend on components. Move shared logic into hooks/lib instead.',
        }],
      }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/__tests__/**', '**/*.test.*', '**/*.spec.*', '**/*.stories.*'],
    rules: {
      'no-restricted-syntax': ['error', ...uncheckedJsonCasts],
    },
  },
  {
    files: ['src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        regex: '^(?!(@videoq/domain/|\\./))',
        message: 'Application workflows must not depend on React, browser adapters, RPC or API clients.',
      }] }],
      'no-restricted-syntax': ['error',
        { selector: 'ImportExpression', message: 'Inject external capabilities into application workflows.' },
        { selector: 'TSImportType', message: 'Use explicit application contracts.' },
        { selector: 'CallExpression[callee.name="require"]', message: 'Application workflows cannot load external implementations.' },
        ...uncheckedJsonCasts,
      ],
    },
  },
  {
    files: ['**/*.stories.{ts,tsx}', '.storybook/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    // UI utility modules often export helpers/constants alongside components
    files: ['src/components/ui/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    files: [
      '**/__tests__/**/*.{ts,tsx}',
      '**/*.{test,spec}.{ts,tsx}',
    ],
    languageOptions: {
      globals: {
        // Vitest globals (we run with `globals: true` in vitest config)
        vi: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        beforeAll: 'readonly',
        beforeEach: 'readonly',
        afterAll: 'readonly',
        afterEach: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    files: ['vitest.setup.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    // vitest.config.ts runs `*.test.ts` in node and `*.test.tsx` in jsdom.
    // A test that needs the DOM must be named `.test.tsx`.
    files: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        group: ['@testing-library/*', '@test/console'],
        message: 'DOM tests run in jsdom only when named *.test.tsx.',
      }] }],
      'no-restricted-globals': ['error',
        ...['window', 'document', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'location'].map(name => ({
          name, message: '*.test.ts runs in node. Rename the test to *.test.tsx to use the DOM.',
        })),
      ],
    },
  },
  {
    // The environment is chosen by file name, not per-file control comments.
    files: ['**/*.{test,spec}.{ts,tsx}'],
    rules: {
      'no-warning-comments': ['error', { terms: ['@vitest-environment'], location: 'start' }],
    },
  },
])

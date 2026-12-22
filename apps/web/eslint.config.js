import reactRefresh from 'eslint-plugin-react-refresh'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import vitest from '@vitest/eslint-plugin'
import testingLibrary from 'eslint-plugin-testing-library'
import { workspaceConfig } from '../../eslint.shared.mjs'
import { defineConfig, globalIgnores } from 'eslint/config'

// A response body is untrusted input: parse it with a schema instead of asserting its type.
const uncheckedJsonCasts = [
  'TSAsExpression:not([typeAnnotation.type="TSUnknownKeyword"]) > AwaitExpression > CallExpression[callee.property.name="json"]',
  'TSAsExpression:not([typeAnnotation.type="TSUnknownKeyword"]) > CallExpression[callee.property.name="json"]',
].map(selector => ({ selector, message: 'Do not cast response.json(); receive it as unknown and validate it with a schema.' }))

const testFiles = ['**/__tests__/**', '**/*.test.*', '**/*.spec.*', '**/*.stories.*']
const layoutImportPattern = {
  group: ['**/AppNav', '**/AppNav.*', '**/AppFooter', '**/AppFooter.*', '**/AppPageShell', '**/AppPageShell.*', '**/AuthLayout', '**/AuthLayout.*', '**/AuthPageFooter', '**/AuthPageFooter.*', '**/AppRouteLayout', '**/AppRouteLayout.*', '**/RouteContent', '**/RouteContent.*'],
  message: 'Layouts belong to parent routes in App.tsx. Pages must render content only so loading and errors cannot remove navigation.',
}

// Feature folders under components/ must not import each other, and common/ must not import features.
const featureFolders = ['auth', 'chat', 'dashboard', 'home', 'landing', 'seo', 'video']
// Reviewed exceptions to the feature isolation rule. Each needs a reason a human accepted.
const featureImportExceptions = [
  {
    file: 'src/components/video/course-detail/VideoCourseDetailView.tsx',
    feature: 'video',
    allow: ['chat', 'dashboard'],
    reason: 'The course detail screen composes the chat panel and analytics dialog; this is screen assembly, not a shared part.',
  },
  {
    file: 'src/components/video/SharedCourseView.tsx',
    feature: 'video',
    allow: ['chat'],
    reason: 'The shared course screen composes the chat panel next to the player; it is shared by SharePage and TryPage so it cannot live in a page.',
  },
]
// Matches both `@/components/<feature>` and relative `../<feature>` specifiers.
function featureImportPattern(forbidden, owner) {
  return {
    regex: `^(@/components/|(\\.\\./)+)(${forbidden.join('|')})(/|$)`,
    message: `components/${owner} must not import from another feature folder (${forbidden.join(', ')}). Move the shared part to components/common, or compose features in a page.`,
  }
}

// Presentational components (*View.tsx, ui, common) receive data and callbacks as props.
// Runtime imports of the communication layer belong in hooks (type imports stay allowed).
// Existing violations are recorded in eslint-suppressions.json; only new ones fail.
// Plan to shrink the suppressions: move the communication calls out of the suppressed files
// into hooks (#2020), then run `eslint --prune-suppressions` so the entries are removed and cannot return.
const communicationImportPattern = {
  group: [
    '@/lib/api', '@/lib/trpc', '@/lib/auth-client', '@/lib/queryClient', '@/lib/jsonFetch',
    '**/lib/api', '**/lib/trpc', '**/lib/auth-client', '**/lib/queryClient', '**/lib/jsonFetch',
    '@tanstack/react-query', '@trpc/**',
  ],
  allowTypeImports: true,
  message: 'Presentational components must not import the communication layer at runtime. Fetch data in a hook and pass it as props (type imports are allowed).',
}

// A rule block replaces the previous no-restricted-imports options for the same files, so every
// block lists the full pattern set that applies to its files.
function componentBoundaryBlocks() {
  const blocks = []
  for (const owner of [...featureFolders, 'common']) {
    const everyone = featureFolders.filter(name => name !== owner)
    const exceptions = featureImportExceptions.filter(entry => entry.feature === owner)
    const exceptionFiles = exceptions.map(entry => entry.file)
    const folder = `src/components/${owner}`
    const alwaysPresentational = owner === 'common'
    // Feature isolation and layouts for every non-test file of the folder.
    blocks.push({
      files: [`${folder}/**/*.{ts,tsx}`],
      ignores: [...exceptionFiles, ...testFiles],
      rules: { 'no-restricted-imports': ['error', { patterns: [layoutImportPattern, featureImportPattern(everyone, owner), ...(alwaysPresentational ? [communicationImportPattern] : [])] }] },
    })
    // Tests and stories may reach layouts but not other features.
    blocks.push({
      files: testFiles.map(glob => `${folder}/${glob}`),
      rules: { 'no-restricted-imports': ['error', { patterns: [featureImportPattern(everyone, owner)] }] },
    })
    if (!alwaysPresentational) {
      blocks.push({
        files: [`${folder}/**/*View.tsx`],
        ignores: [...exceptionFiles, ...testFiles],
        rules: { 'no-restricted-imports': ['error', { patterns: [layoutImportPattern, featureImportPattern(everyone, owner), communicationImportPattern] }] },
      })
    }
    for (const { file, allow } of exceptions) {
      const forbidden = everyone.filter(name => !allow.includes(name))
      blocks.push({
        files: [file],
        rules: { 'no-restricted-imports': ['error', { patterns: [layoutImportPattern, featureImportPattern(forbidden, owner), communicationImportPattern] }] },
      })
    }
  }
  // layout is not a feature folder, but its *View.tsx files are presentational too.
  blocks.push({
    files: ['src/components/layout/**/*View.tsx'],
    ignores: testFiles.map(glob => `src/components/layout/${glob}`),
    rules: { 'no-restricted-imports': ['error', { patterns: [communicationImportPattern] }] },
  })
  // ui is presentational but not a feature folder.
  blocks.push({
    files: ['src/components/ui/**/*.{ts,tsx}'],
    ignores: testFiles,
    rules: { 'no-restricted-imports': ['error', { patterns: [layoutImportPattern, communicationImportPattern] }] },
  })
  return blocks
}

// Pages are route entry points and must not import each other; shared UI belongs in components/.
const pageImportPattern = {
  group: ['@/pages/**', '**/pages/**', './*'],
  message: 'Pages must not import other pages. Move shared UI into components/.',
}
// Reviewed exceptions: route-level composition of one page by another.
const pageImportExceptions = [
  { files: ['src/pages/HomePage.tsx', 'src/pages/HomeDashboard.tsx'], reason: 'The landing page is the signed-out face of the "/" route, so HomePage and HomeDashboard compose it.' },
  { files: ['src/pages/SignupPage.tsx'], reason: 'Signup is the login screen in signup mode, a route-level alias rather than shared UI.' },
  { files: ['src/pages/GuidePage.tsx'], reason: 'An unknown guide slug renders the app\'s not-found route.' },
]

// Parent-relative paths hide which folder a module belongs to, so path-based boundary rules can miss them.
// Import src modules through `@/`, Storybook fixtures through `@fixtures/` and mocks through `@mocks/`.
// The typescript-eslint copy of the rule is used so these options do not replace the boundary blocks above.
const parentImportMessage = 'Do not import with a parent-relative path (../). Use @/ for src, and @fixtures/ or @mocks/ for Storybook data.'
// Reviewed exceptions: modules outside src and .storybook that no alias covers. Only the listed specifiers are allowed.
const parentImportExceptions = [
  { file: 'src/lib/transcript/__tests__/srt.test.ts', allow: ['../../../../../../packages/trpc/test-fixtures/srt.json'], reason: 'Shares the SRT cases owned by packages/trpc.' },
  { file: 'src/lib/__tests__/landingCollector.test.ts', allow: ['../../../worker/landing-events'], reason: 'Tests the Cloudflare worker module, which sits beside src.' },
  { file: 'src/lib/__tests__/apiUrlEnv.test.ts', allow: ['../../../api-url-env'], reason: 'Tests the build-time env check, which sits beside src.' },
  { file: 'src/lib/__tests__/htmlInspection.test.ts', allow: ['../../../scripts/html-text.mjs'], reason: 'Tests a build script, which sits beside src.' },
  { file: 'src/pages/ProductFilm.stories.tsx', allow: ['../../../demo-video/content/x-ad-en.json', '../../../demo-video/content/answer.json', '../../../demo-video/public/product-film-en/lesson.webm'], reason: 'Renders the product film assets owned by apps/demo-video.' },
]
const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function parentImportRule(allow = []) {
  const allowed = allow.length ? `(?!(${allow.map(escapeRegex).join('|')})$)` : ''
  return ['error', { patterns: [{ regex: `^${allowed}\\.\\.(/|$)`, message: parentImportMessage }] }]
}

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
  ...componentBoundaryBlocks(),
  {
    files: ['src/pages/**/*.{ts,tsx}'],
    ignores: testFiles,
    rules: { 'no-restricted-imports': ['error', { patterns: [layoutImportPattern, pageImportPattern] }] },
  },
  ...pageImportExceptions.map(({ files }) => ({
    files,
    rules: { 'no-restricted-imports': ['error', { patterns: [layoutImportPattern] }] },
  })),
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: parentImportExceptions.map(entry => entry.file),
    rules: { '@typescript-eslint/no-restricted-imports': parentImportRule() },
  },
  ...parentImportExceptions.map(({ file, allow }) => ({
    files: [file],
    rules: { '@typescript-eslint/no-restricted-imports': parentImportRule(allow) },
  })),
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
        // './' siblings only; a './../' path would escape the application folder.
        regex: '^(?!(@videoq/domain/|\\./(?!(.*/)?\\.\\.(/|$))))',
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
    // Controls must expose a role and an accessible name (#2035).
    // Existing violations are recorded in eslint-suppressions.json; new ones fail.
    files: ['src/**/*.tsx', '.storybook/**/*.tsx'],
    extends: [jsxA11y.flatConfigs.recommended],
    rules: {
      // A scrolling group of suggestion chips must be keyboard scrollable (axe scrollable-region-focusable).
      'jsx-a11y/no-noninteractive-tabindex': ['error', { roles: ['tabpanel', 'group'] }],
    },
  },
  {
    files: ['**/__tests__/**/*.{ts,tsx}', '**/*.{test,spec}.{ts,tsx}'],
    ignores: ['e2e/**'],
    plugins: { vitest },
    extends: [testingLibrary.configs['flat/react']],
    rules: {
      ...vitest.configs.recommended.rules,
      'vitest/expect-expect': 'error',
      'vitest/no-conditional-in-test': 'error',
      'testing-library/prefer-screen-queries': 'error',
    },
  },
  {
    // Prefer role/label queries over class or DOM-structure selectors (#2036).
    // Allowed exceptions are documented in TESTING.md; mark them with an eslint-disable comment and a reason.
    files: ['**/__tests__/**/*.{ts,tsx}', '**/*.{test,spec}.{ts,tsx}', '**/*.stories.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['warn', {
        selector: 'MemberExpression[property.name=/^querySelector(All)?$/]',
        message: 'Use getByRole/getByLabelText. See apps/web/TESTING.md for allowed querySelector exceptions (e.g. <video>, <canvas>, third-party markup).',
      }],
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

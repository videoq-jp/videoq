import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'fs'
import { resolve, dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { afterAll, beforeAll, describe, it, expect } from 'vitest'
import { ESLint } from 'eslint'

const __dirname = dirname(fileURLToPath(import.meta.url))

type RuleId = 'no-restricted-imports' | 'no-restricted-syntax' | 'no-restricted-globals' | 'no-warning-comments'
type BoundaryCase = {
  name: string
  /** Directory the fixture is written to (a temp folder is created below it) unless `path` is given. */
  directory?: string
  file?: string
  /** Exact repo path for rules that match one file; linted as in-memory text under that path. */
  path?: string
  source: string
  /** Rules that must report. Omit for code that must not trigger any restricted-* rule. */
  rules?: RuleId[]
  /** Text that must appear in a reported message (the message tells the author where to move the code). */
  hint?: string
}

const jsx = (specifier: string, name = 'Example') =>
  `import { ${name} } from '${specifier}'; export default function Example() { return <${name} />; }`
const typeOnly = (specifier: string, name = 'Example') =>
  `import type { ${name} } from '${specifier}'; export type Alias = ${name}`

// Layout ownership: pages and components must not import route layouts.
const layoutCases: BoundaryCase[] = [
  { name: 'page imports AppPageShell via alias', directory: 'src/pages', file: 'Example.tsx', source: jsx('@/components/layout/AppPageShell', 'AppPageShell'), rules: ['no-restricted-imports'] },
  { name: 'page imports AuthLayout via relative path', directory: 'src/pages', file: 'Example.tsx', source: jsx('../components/layout/AuthLayout', 'AuthLayout'), rules: ['no-restricted-imports'] },
  { name: 'page imports AppFooter with extension', directory: 'src/pages', file: 'Example.tsx', source: jsx('@/components/layout/AppFooter.tsx', 'AppFooter'), rules: ['no-restricted-imports'] },
  { name: 'page imports AuthPageFooter', directory: 'src/pages', file: 'Example.tsx', source: jsx('@/components/layout/AuthPageFooter', 'AuthPageFooter'), rules: ['no-restricted-imports'] },
  { name: 'page imports AppRouteLayout', directory: 'src/pages', file: 'Example.tsx', source: jsx('@/components/layout/AppRouteLayout', 'AppRouteLayout'), rules: ['no-restricted-imports'] },
  { name: 'page imports RouteContent', directory: 'src/pages', file: 'Example.tsx', source: jsx('@/components/layout/RouteContent', 'RouteContent'), rules: ['no-restricted-imports'] },
  { name: 'component imports AppNav', directory: 'src/components/video', file: 'Example.tsx', source: jsx('@/components/layout/AppNav', 'AppNav'), rules: ['no-restricted-imports'] },
  { name: 'presentational *View.tsx still cannot import a layout', directory: 'src/components/video', file: 'ExampleView.tsx', source: jsx('@/components/layout/AppNav', 'AppNav'), rules: ['no-restricted-imports'] },
  { name: 'common component cannot import a layout', directory: 'src/components/common', file: 'Example.tsx', source: jsx('@/components/layout/AppNav', 'AppNav'), rules: ['no-restricted-imports'] },
  { name: 'ui component cannot import a layout', directory: 'src/components/ui', file: 'Example.tsx', source: jsx('@/components/layout/AppNav', 'AppNav'), rules: ['no-restricted-imports'] },
  { name: 'hook cannot import a layout', directory: 'src/hooks', file: 'useExample.tsx', source: jsx('@/components/layout/AppNav', 'AppNav'), rules: ['no-restricted-imports'] },
  { name: 'page imports a non-layout UI component', directory: 'src/pages', file: 'Example.tsx', source: jsx('@/components/ui/button', 'Button') },
  { name: 'layout directory may import layout parts', directory: 'src/components/layout', file: 'Example.tsx', source: jsx('./AppNav', 'AppNav') },
  { name: 'test files may import layout parts', directory: 'src/pages', file: 'Example.test.tsx', source: jsx('@/components/layout/AppNav', 'AppNav') },
  { name: 'stories may import layout parts', directory: 'src/pages', file: 'Example.stories.tsx', source: jsx('@/components/layout/AppNav', 'AppNav') },
  { name: 'App.tsx may import layout parts', path: 'src/App.tsx', source: jsx('@/components/layout/AppNav', 'AppNav') },
  { name: 'entry-public-document.tsx may import layout parts', path: 'src/entry-public-document.tsx', source: jsx('@/components/layout/AppNav', 'AppNav') },
]

// hooks and lib sit below components.
const dependencyDirectionCases: BoundaryCase[] = [
  { name: 'hook imports a ui component', directory: 'src/hooks', file: 'useExample.tsx', source: jsx('@/components/ui/button', 'Button'), rules: ['no-restricted-imports'] },
  { name: 'lib imports a common component by relative path', directory: 'src/lib', file: 'example.tsx', source: jsx('../../components/common/MessageAlert', 'MessageAlert'), rules: ['no-restricted-imports'] },
  { name: 'hook imports another hook', directory: 'src/hooks', file: 'useExample.ts', source: `import { useThing } from './useThing'; export const useExample = useThing` },
  { name: 'hook tests may import components', directory: 'src/hooks', file: 'useExample.test.tsx', source: jsx('@/components/ui/button', 'Button') },
  { name: 'components may import hooks', directory: 'src/components/video', file: 'Example.tsx', source: `import { useThing } from '@/hooks/useThing'; export const a = useThing` },
]

// Untrusted JSON must be parsed, not asserted.
const jsonCastCases: BoundaryCase[] = [
  { name: 'casts an awaited response.json()', directory: 'src/lib', file: 'Example.ts', source: `export async function f(r: Response) { return await r.json() as { a: string } }`, rules: ['no-restricted-syntax'] },
  { name: 'casts response.json() promise', directory: 'src/lib', file: 'Example.ts', source: `export function f(r: Response) { return r.json() as Promise<{ a: string }> }`, rules: ['no-restricted-syntax'] },
  { name: 'receives response.json() as unknown', directory: 'src/lib', file: 'Example.ts', source: `export async function f(r: Response) { return await r.json() as unknown }` },
  { name: 'does not cast response.json()', directory: 'src/lib', file: 'Example.ts', source: `export async function f(r: Response) { return await r.json() }` },
  { name: 'tests may cast response.json()', directory: 'src/lib', file: 'Example.test.ts', source: `export async function f(r: Response) { return await r.json() as { a: string } }` },
]

// Application layer: only domain packages and sibling modules, no dynamic loading.
const app = 'src/application'
const applicationCases: BoundaryCase[] = [
  { name: 'imports React', directory: app, source: `import { useState } from 'react'; export const a = useState`, rules: ['no-restricted-imports'] },
  { name: 'imports through the @ alias', directory: app, source: `import { x } from '@/lib/api'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 'imports a parent directory', directory: app, source: `import { x } from '../lib/api'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 're-exports from an external package', directory: app, source: `export * from 'react'`, rules: ['no-restricted-imports'] },
  { name: 'named re-export from an external package', directory: app, source: `export { useState } from 'react'`, rules: ['no-restricted-imports'] },
  { name: 'escapes the folder through ./../', directory: app, source: `import { x } from './../lib/api'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 'escapes the folder through a nested ../', directory: app, source: `import { x } from './a/../../lib/api'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 'imports a nested sibling module', directory: app, source: `import { x } from './nested/sibling'; export const a = x` },
  { name: 'dynamic import()', directory: app, source: `export const a = () => import('./sibling')`, rules: ['no-restricted-syntax'] },
  { name: 'import() type', directory: app, source: `export type A = import('./sibling').B`, rules: ['no-restricted-syntax'] },
  { name: 'require() call', directory: app, source: `declare const require: (id: string) => unknown; export const a = require('./sibling')`, rules: ['no-restricted-syntax'] },
  { name: 'casts response.json()', directory: app, source: `export async function f(r: Response) { return await r.json() as { a: string } }`, rules: ['no-restricted-syntax'] },
  { name: 'imports a domain package', directory: app, source: `import type { X } from '@videoq/domain/video'; export type A = X` },
  { name: 'imports a sibling module', directory: app, source: `import { x } from './sibling'; export const a = x` },
  { name: 're-exports a sibling module', directory: app, source: `export { x } from './sibling'` },
  { name: 'non-application code may import React', directory: 'src/lib', file: 'Example.ts', source: `import { useState } from 'react'; export const a = useState` },
  { name: 'non-application code may use dynamic import()', directory: 'src/lib', file: 'Example.ts', source: `export const a = () => import('react')` },
]

// Test environment is chosen by file name.
const testEnvironmentCases: BoundaryCase[] = [
  {
    name: '*.test.ts reaches for the DOM and picks its own environment',
    directory: 'src/lib',
    file: 'Example.test.ts',
    source: `/* @vitest-environment jsdom */\nimport { screen } from '@testing-library/react'\nexport const title = [document.title, screen]\n`,
    rules: ['no-restricted-imports', 'no-restricted-globals', 'no-warning-comments'],
  },
  { name: '*.test.tsx may use DOM libraries and globals', directory: 'src/lib', file: 'Example.test.tsx', source: `import { screen } from '@testing-library/react'\nexport const title = [document.title, screen]\n` },
  { name: '*.test.ts without DOM access', directory: 'src/lib', file: 'Example.test.ts', source: `export const a = 1\n` },
  { name: '*.test.tsx picks its own environment', directory: 'src/lib', file: 'Example.test.tsx', source: `// @vitest-environment node\nexport const a = 1\n`, rules: ['no-warning-comments'] },
]

// Feature folders under components/ do not import each other; shared parts live in components/common.
const featureCases: BoundaryCase[] = [
  { name: 'video imports auth via alias', directory: 'src/components/video', file: 'Example.tsx', source: jsx('@/components/auth/ErrorMessage'), rules: ['no-restricted-imports'], hint: 'components/common' },
  { name: 'video imports auth via relative path', directory: 'src/components/video/detail', file: 'Example.tsx', source: jsx('../../auth/ErrorMessage'), rules: ['no-restricted-imports'], hint: 'components/common' },
  { name: 'chat imports video', directory: 'src/components/chat', file: 'Example.tsx', source: jsx('@/components/video/CourseThing'), rules: ['no-restricted-imports'], hint: 'components/common' },
  { name: 'auth imports home', directory: 'src/components/auth', file: 'Example.tsx', source: jsx('@/components/home/Thing'), rules: ['no-restricted-imports'], hint: 'components/common' },
  { name: 'common imports a feature', directory: 'src/components/common', file: 'Example.tsx', source: jsx('@/components/video/ViewerHeader'), rules: ['no-restricted-imports'], hint: 'components/common' },
  { name: 'feature test imports another feature', directory: 'src/components/video', file: 'Example.test.tsx', source: jsx('@/components/auth/ErrorMessage'), rules: ['no-restricted-imports'] },
  { name: 'feature story imports another feature', directory: 'src/components/video', file: 'Example.stories.tsx', source: jsx('@/components/chat/ChatPanel'), rules: ['no-restricted-imports'] },
  { name: 'video imports common', directory: 'src/components/video', file: 'Example.tsx', source: jsx('@/components/common/ErrorMessage') },
  { name: 'video imports ui', directory: 'src/components/video', file: 'Example.tsx', source: jsx('@/components/ui/button') },
  { name: 'video imports a sibling by ./ path', directory: 'src/components/video/detail', file: 'Example.tsx', source: jsx('./ViewerHeader') },
  { name: 'video imports its own folder by alias', directory: 'src/components/video', file: 'Example.tsx', source: jsx('@/components/video/ViewerHeader') },
  { name: 'video imports a hook', directory: 'src/components/video', file: 'Example.tsx', source: `import { useThing } from '@/hooks/useThing'; export const a = useThing` },
  { name: 'a page may compose features', directory: 'src/pages', file: 'Example.tsx', source: jsx('@/components/chat/ChatPanel') },
  { name: 'layout may compose features', directory: 'src/components/layout', file: 'Example.tsx', source: jsx('@/components/auth/ErrorMessage') },
  // Reviewed exceptions (see featureImportExceptions in eslint.config.js).
  { name: 'course detail screen may compose chat', path: 'src/components/video/course-detail/VideoCourseDetailView.tsx', source: jsx('@/components/chat/ChatPanel') },
  { name: 'course detail screen may compose dashboard', path: 'src/components/video/course-detail/VideoCourseDetailView.tsx', source: jsx('@/components/dashboard/Thing') },
  { name: 'course detail screen still cannot import auth', path: 'src/components/video/course-detail/VideoCourseDetailView.tsx', source: jsx('@/components/auth/ErrorMessage'), rules: ['no-restricted-imports'] },
  { name: 'shared course screen may compose chat', path: 'src/components/video/SharedCourseView.tsx', source: jsx('@/components/chat/ChatPanel') },
  { name: 'shared course screen still cannot import dashboard', path: 'src/components/video/SharedCourseView.tsx', source: jsx('@/components/dashboard/Thing'), rules: ['no-restricted-imports'] },
  { name: 'other video files do not inherit the chat exception', directory: 'src/components/video/course-detail', file: 'Example.tsx', source: jsx('@/components/chat/ChatPanel'), rules: ['no-restricted-imports'] },
]

// Presentational components (*View.tsx, ui, common) must not import the communication layer at runtime.
const communicationCases: BoundaryCase[] = [
  { name: '*View.tsx imports apiClient', directory: 'src/components/video', file: 'ExampleView.tsx', source: `import { apiClient } from '@/lib/api'; export const a = apiClient`, rules: ['no-restricted-imports'] },
  { name: '*View.tsx imports apiClient by relative path', directory: 'src/components/video/detail', file: 'ExampleView.tsx', source: `import { apiClient } from '../../../lib/api'; export const a = apiClient`, rules: ['no-restricted-imports'] },
  { name: '*View.tsx imports trpc', directory: 'src/components/chat', file: 'ExampleView.tsx', source: `import { trpc } from '@/lib/trpc'; export const a = trpc`, rules: ['no-restricted-imports'] },
  { name: '*View.tsx imports auth-client', directory: 'src/components/auth', file: 'ExampleView.tsx', source: `import { authClient } from '@/lib/auth-client'; export const a = authClient`, rules: ['no-restricted-imports'] },
  { name: '*View.tsx imports react-query', directory: 'src/components/video', file: 'ExampleView.tsx', source: `import { useQuery } from '@tanstack/react-query'; export const a = useQuery`, rules: ['no-restricted-imports'] },
  { name: 'layout *View.tsx imports trpc', directory: 'src/components/layout', file: 'ExampleView.tsx', source: `import { trpc } from '@/lib/trpc'; export const a = trpc`, rules: ['no-restricted-imports'] },
  { name: '*View.tsx imports the queryClient', directory: 'src/components/video', file: 'ExampleView.tsx', source: `import { queryClient } from '@/lib/queryClient'; export const a = queryClient`, rules: ['no-restricted-imports'] },
  { name: '*View.tsx imports a trpc package', directory: 'src/components/video', file: 'ExampleView.tsx', source: `import { createTRPCClient } from '@trpc/client'; export const a = createTRPCClient`, rules: ['no-restricted-imports'] },
  { name: 'ui imports apiClient', directory: 'src/components/ui', file: 'example.tsx', source: `import { apiClient } from '@/lib/api'; export const a = apiClient`, rules: ['no-restricted-imports'] },
  { name: 'common imports react-query', directory: 'src/components/common', file: 'Example.tsx', source: `import { useQuery } from '@tanstack/react-query'; export const a = useQuery`, rules: ['no-restricted-imports'] },
  { name: 'common keeps the feature isolation while restricting the communication layer', directory: 'src/components/common', file: 'Example.tsx', source: `import { x } from '@/components/video/Thing'; import { apiClient } from '@/lib/api'; export const a = [x, apiClient]`, rules: ['no-restricted-imports'] },
  { name: '*View.tsx imports only a type from the communication layer', directory: 'src/components/video', file: 'ExampleView.tsx', source: typeOnly('@/lib/api', 'Video') },
  { name: '*View.tsx inline type specifier from the communication layer', directory: 'src/components/video', file: 'ExampleView.tsx', source: `import { type Video } from '@/lib/api'; export type A = Video` },
  { name: 'ui imports only a type from the communication layer', directory: 'src/components/ui', file: 'example.tsx', source: typeOnly('@/lib/api', 'Video') },
  { name: '*View.tsx imports a pure helper from lib', directory: 'src/components/video', file: 'ExampleView.tsx', source: `import { formatDate } from '@/lib/utils/video'; export const a = formatDate` },
  { name: 'a container component (not *View.tsx) may fetch', directory: 'src/components/video', file: 'Example.tsx', source: `import { apiClient } from '@/lib/api'; export const a = apiClient` },
  { name: 'a *View.tsx test may use the communication layer', directory: 'src/components/video', file: 'ExampleView.test.tsx', source: `import { apiClient } from '@/lib/api'; export const a = apiClient` },
  { name: 'a *View.tsx story may use the communication layer', directory: 'src/components/video', file: 'ExampleView.stories.tsx', source: `import { apiClient } from '@/lib/api'; export const a = apiClient` },
  { name: 'a page may use the communication layer', directory: 'src/pages', file: 'Example.tsx', source: `import { apiClient } from '@/lib/api'; export const a = apiClient` },
  { name: 'a hook may use the communication layer', directory: 'src/hooks', file: 'useExample.ts', source: `import { apiClient } from '@/lib/api'; export const a = apiClient` },
]

// Pages are route entry points: they must not import each other.
const pageCases: BoundaryCase[] = [
  { name: 'page imports another page via alias', directory: 'src/pages', file: 'Example.tsx', source: jsx('@/pages/LoginPage'), rules: ['no-restricted-imports'], hint: 'components' },
  { name: 'page imports a sibling page', directory: 'src/pages', file: 'Example.tsx', source: jsx('./LoginPage'), rules: ['no-restricted-imports'], hint: 'components' },
  { name: 'page imports a page by relative pages path', directory: 'src/pages', file: 'Example.tsx', source: jsx('../pages/LoginPage'), rules: ['no-restricted-imports'], hint: 'components' },
  { name: 'page imports a component', directory: 'src/pages', file: 'Example.tsx', source: jsx('@/components/video/SharedCourseView') },
    { name: 'page imports a hook', directory: 'src/pages', file: 'Example.tsx', source: `import { useThing } from '@/hooks/useThing'; export const a = useThing` },
  { name: 'page test imports its page', directory: 'src/pages', file: 'Example.test.tsx', source: jsx('./LoginPage') },
  { name: 'page story imports its page', directory: 'src/pages', file: 'Example.stories.tsx', source: jsx('./LoginPage') },
  { name: 'non-page code may import pages', directory: 'src/components/video', file: 'Example.tsx', source: jsx('@/pages/LoginPage') },
  // Reviewed exceptions (see pageImportExceptions in eslint.config.js).
  { name: 'HomePage may compose LandingPage', path: 'src/pages/HomePage.tsx', source: jsx('@/pages/LandingPage') },
  { name: 'HomeDashboard may compose LandingPage', path: 'src/pages/HomeDashboard.tsx', source: jsx('@/pages/LandingPage') },
  { name: 'SignupPage may compose LoginPage', path: 'src/pages/SignupPage.tsx', source: jsx('./LoginPage') },
  { name: 'GuidePage may render NotFoundPage', path: 'src/pages/GuidePage.tsx', source: jsx('@/pages/NotFoundPage') },
  { name: 'exceptions still cannot import layouts', path: 'src/pages/HomePage.tsx', source: jsx('@/components/layout/AppNav', 'AppNav'), rules: ['no-restricted-imports'] },
]

// Parent-directory imports hide cross-folder dependencies from the path rules, so src uses "@/" (#2030).
const parentImportCases: BoundaryCase[] = [
  { name: 'page imports a component by ../', directory: 'src/pages', file: 'Example.tsx', source: jsx('../components/video/SharedCourseView'), rules: ['no-restricted-imports'], hint: '@/' },
  { name: 'component imports lib by ../../', directory: 'src/components/video', file: 'Example.tsx', source: jsx('../../lib/thing'), rules: ['no-restricted-imports'], hint: '@/' },
  { name: 'presentational *View.tsx imports by ../', directory: 'src/components/video', file: 'ExampleView.tsx', source: jsx('../ViewerHeader'), rules: ['no-restricted-imports'], hint: '@/' },
  { name: 'common component imports by ../', directory: 'src/components/common', file: 'Example.tsx', source: jsx('../ui/button'), rules: ['no-restricted-imports'] },
  { name: 'ui component imports by ../', directory: 'src/components/ui', file: 'example.tsx', source: jsx('../common/Thing'), rules: ['no-restricted-imports'] },
  { name: 'layout component imports by ../', directory: 'src/components/layout', file: 'Example.tsx', source: jsx('../ui/button'), rules: ['no-restricted-imports'] },
  { name: 'hook imports by ../', directory: 'src/hooks', file: 'useExample.ts', source: `import { x } from '../lib/thing'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 'lib imports by ../', directory: 'src/lib', file: 'Example.ts', source: `import { x } from '../hooks/thing'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 'src root file imports by ../', directory: 'src', file: 'Example.ts', source: `import { x } from '../lib/thing'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 'App.tsx is not exempt', path: 'src/App.tsx', source: jsx('../components/ui/button'), rules: ['no-restricted-imports'] },
  { name: 'imports through ./../', directory: 'src/lib', file: 'Example.ts', source: `import { x } from './../hooks/thing'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 'imports the parent index with ..', directory: 'src/lib', file: 'Example.ts', source: `import { x } from '..'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 're-exports from ../', directory: 'src/lib', file: 'Example.ts', source: `export * from '../hooks/thing'`, rules: ['no-restricted-imports'] },
  { name: 'type import from ../', directory: 'src/lib', file: 'Example.ts', source: typeOnly('../hooks/thing'), rules: ['no-restricted-imports'] },
  { name: 'test imports by ../', directory: 'src/lib/__tests__', file: 'Example.test.ts', source: `import { x } from '../thing'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 'DOM test imports by ../', directory: 'src/components/video', file: 'Example.test.tsx', source: jsx('../common/Thing'), rules: ['no-restricted-imports'] },
  { name: 'story imports by ../', directory: 'src/components/video', file: 'Example.stories.tsx', source: jsx('../common/Thing'), rules: ['no-restricted-imports'] },
  { name: 'application workflow imports by ../', directory: app, source: `import { x } from '../lib/thing'; export const a = x`, rules: ['no-restricted-imports'] },
  { name: 'page imports by alias', directory: 'src/pages', file: 'Example.tsx', source: jsx('@/components/video/SharedCourseView') },
  { name: 'same-folder ./ import', directory: 'src/lib', file: 'Example.ts', source: `import { x } from './thing'; export const a = x` },
  { name: 'nested ./ import', directory: 'src/lib', file: 'Example.ts', source: `import { x } from './nested/thing'; export const a = x` },
  { name: 'file name that merely starts with dots', directory: 'src/lib', file: 'Example.ts', source: `import { x } from './..hidden'; export const a = x` },
  { name: 'test imports by alias', directory: 'src/lib/__tests__', file: 'Example.test.ts', source: `import { x } from '@/lib/thing'; export const a = x` },
  // Paths outside src are exempt from the rule.
  { name: 'e2e code may use ../', directory: 'e2e', file: 'Example.ts', source: `import { x } from '../src/thing'; export const a = x` },
  { name: 'Storybook config may use ../', path: '.storybook/example.ts', source: `import { x } from '../src/thing'; export const a = x` },
]

const restrictedRules = new Set<string>(['no-restricted-imports', 'no-restricted-syntax', 'no-restricted-globals', 'no-warning-comments'])
const groups: Array<[string, BoundaryCase[]]> = [
  ['layout ownership', layoutCases],
  ['hooks and lib stay below components', dependencyDirectionCases],
  ['response.json() is not cast', jsonCastCases],
  ['application layer', applicationCases],
  ['test environment by file name', testEnvironmentCases],
  ['feature folder isolation', featureCases],
  ['presentational components and the communication layer', communicationCases],
  ['pages do not import pages', pageCases],
  ['src does not import parent directories', parentImportCases],
]
const cases = groups.flatMap(([, entries]) => entries)

describe('eslint.config.js', () => {
  const cwd = resolve(__dirname, '../..')
  const configContent = readFileSync(resolve(cwd, 'eslint.config.js'), 'utf-8')
  const fixtures = new Map<BoundaryCase, string>()
  const results = new Map<BoundaryCase, ESLint.LintResult>()
  const created: string[] = []

  beforeAll(async () => {
    // CI uses a cached TypeScript program. Write every file before creating it;
    // lintText over placeholder files can otherwise receive a stale source AST.
    for (const entry of cases) {
      if (entry.path) continue
      const directory = mkdtempSync(resolve(cwd, entry.directory!, 'eslint-config-'))
      created.push(directory)
      const fixture = join(directory, entry.file ?? 'example.ts')
      fixtures.set(entry, fixture)
      writeFileSync(fixture, entry.source)
    }
    const eslint = new ESLint({ cwd })
    const linted = new Map((await eslint.lintFiles([...fixtures.values()])).map(result => [result.filePath, result]))
    // In CI typescript-eslint infers a single run and parses existing files from its cached program on disk,
    // which would replace the in-memory text below with the real file. Opt out so lintText checks the given source.
    const textEslint = new ESLint({
      cwd,
      overrideConfig: { languageOptions: { parserOptions: { disallowAutomaticSingleRunInference: true } } },
    })
    for (const entry of cases) {
      if (entry.path) {
        // Reviewed exceptions match one exact file, so they are linted as in-memory text under their real paths.
        const [result] = await textEslint.lintText(entry.source, { filePath: resolve(cwd, entry.path) })
        results.set(entry, result)
      } else {
        results.set(entry, linted.get(fixtures.get(entry)!)!)
      }
    }
  }, 600_000)

  afterAll(() => {
    for (const directory of created) rmSync(directory, { recursive: true, force: true })
  })

  it('ignores coverage directory', () => {
    expect(configContent).toMatch(/globalIgnores\(\[.*'coverage'.*\]\)/s)
  })

  const restrictedMessages = (entry: BoundaryCase) =>
    (results.get(entry)?.messages ?? []).filter(message => restrictedRules.has(message.ruleId ?? ''))

  describe.each(groups)('%s', (_title, entries) => {
    const rejected = entries.filter((entry): entry is BoundaryCase & { rules: RuleId[] } => entry.rules !== undefined)
    const hinted = rejected.filter((entry): entry is typeof entry & { hint: string } => entry.hint !== undefined)
    const allowed = entries.filter(entry => entry.rules === undefined)

    it.each(rejected.map(entry => [entry.name, entry] as const))('reports: %s', (_name, entry) => {
      const messages = restrictedMessages(entry)
      expect(messages.map(message => message.ruleId).sort()).toEqual(expect.arrayContaining([...entry.rules].sort()))
      expect(messages.every(message => entry.rules.includes(message.ruleId as RuleId))).toBe(true)
      expect(messages.every(message => message.severity === 2)).toBe(true)
    })

    it.each(hinted.map(entry => [entry.name, entry] as const))('explains where to move the code: %s', (_name, entry) => {
      expect(restrictedMessages(entry).map(message => message.message).join('\n')).toContain(entry.hint)
    })

    it.each(allowed.map(entry => [entry.name, entry] as const))('allows: %s', (_name, entry) => {
      expect(restrictedMessages(entry)).toEqual([])
    })
  })

  it('records every reviewed exception with a reason', () => {
    expect(configContent).toMatch(/featureImportExceptions = \[/)
    expect(configContent.match(/reason: '/g)?.length).toBeGreaterThanOrEqual(5)
  })
})

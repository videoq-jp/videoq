import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
// @ts-expect-error -- plain .mjs build helper without type declarations
import { buildOutput, buildPublicDocuments, publicEntryChunk, publicGraph, staticDocumentHtml } from './public-build.mjs'

const chunk = (fileName: string, extra: Record<string, unknown> = {}) => ({
  type: 'chunk', fileName, isEntry: false, imports: [], dynamicImports: [], modules: {}, ...extra,
})
const asset = { type: 'asset', fileName: 'assets/a.css' }

describe('buildOutput', () => {
  it('reads a single build result', () => {
    expect(buildOutput({ output: [asset] })).toEqual([asset])
  })

  it('concatenates the outputs of a multi-build result', () => {
    expect(buildOutput([{ output: [asset] }, { output: [chunk('a.js')] }])).toHaveLength(2)
  })
})

describe('publicEntryChunk', () => {
  it('returns the entry chunk and ignores assets and other chunks', () => {
    const entry = chunk('assets/public-a.js', { isEntry: true })
    expect(publicEntryChunk([asset, chunk('assets/shared.js'), entry])).toBe(entry)
  })

  it('fails when the build has no entry chunk, so pages never reference a missing script', () => {
    expect(() => publicEntryChunk([asset, chunk('assets/shared.js')])).toThrow('Missing public document script')
  })
})

describe('publicGraph', () => {
  const root = '/work/web'

  it('lists chunks only, with root-relative module paths', () => {
    const graph = publicGraph([
      asset,
      chunk('assets/public-a.js', {
        isEntry: true, imports: ['assets/shared.js'], dynamicImports: ['assets/lazy.js'],
        modules: { [`${root}/src/public-document.ts`]: {}, [`${root}/node_modules/x/index.js`]: {} },
      }),
    ], root)
    expect(graph).toEqual({
      schemaVersion: 1,
      chunks: [{
        file: 'assets/public-a.js', imports: ['assets/shared.js'], dynamicImports: ['assets/lazy.js'],
        modules: ['src/public-document.ts', 'node_modules/x/index.js'],
      }],
    })
  })

  it('normalises Windows separators in module paths', () => {
    const graph = publicGraph([chunk('a.js', { modules: { [`${root}/src/a\\b.ts`]: {} } })], root)
    expect(graph.chunks[0].modules).toEqual(['src/a/b.ts'])
  })
})

describe('staticDocumentHtml', () => {
  const template = [
    '<!doctype html><html lang="ja"><head><title>old</title>',
    '<script type="module" src="/assets/index-a.js"></script>',
    '<link rel="modulepreload" href="/assets/vendor.js"></head>',
    '<body><div id="root"></div><noscript>template</noscript></body></html>',
  ].join('')
  const metadata = { locale: 'en', title: 'New title', description: 'd', canonical: 'https://example.test/en', alternates: [] }
  const html: string = staticDocumentHtml(template, metadata, 'assets/public-a.js', '<h1>Hi</h1>')

  it('loads only the public script, never the SPA entry or preloads', () => {
    expect(html).toContain('<script type="module" src="/assets/public-a.js"></script></body>')
    expect(html).not.toContain('index-a.js')
    expect(html).not.toContain('modulepreload')
  })

  it('applies the page metadata and renders the body', () => {
    expect(html).toContain('<title>New title</title>')
    expect(html).toContain('lang="en"')
    expect(html).toContain('<h1>Hi</h1>')
  })
})

describe('buildPublicDocuments', () => {
  const entry = chunk('assets/public-a.js', { isEntry: true, modules: { '/site/web/src/public-document.ts': {} } })
  let directory: string
  beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'videoq-public-build-')) })
  afterEach(async () => { await rm(directory, { recursive: true, force: true }) })

  const setup = (output: unknown[] = [entry]) => {
    const builds: { build: { ssr?: string; outDir: string } }[] = []
    const loaded: string[] = []
    const deps = {
      build: async (config: { build: { ssr?: string; outDir: string } }) => { builds.push(config); return config.build.ssr ? {} : { output } },
      load: async (file: string) => {
        loaded.push(file)
        return { renderPublicDocument: async (path: string, locale: string) => `<h1>${path} ${locale}</h1>`, publicDocumentMetadata: (_path: string, locale: string) => ({ locale, title: 'T', description: 'd', canonical: 'c', alternates: [] }) }
      },
      web: join(directory, 'web'), dist: join(directory, 'dist'), bundle: join(directory, 'bundle'),
    }
    return { builds, loaded, deps }
  }

  it('builds the server renderer, then the browser script, and loads the renderer', async () => {
    const { builds, loaded, deps } = setup()
    await buildPublicDocuments(deps)
    expect(builds.map(config => config.build.ssr)).toEqual(['src/entry-public-document.tsx', undefined])
    expect(builds[0].build.outDir).toBe(join(directory, 'bundle/public'))
    expect(builds[1].build.outDir).toBe(deps.dist)
    expect(loaded).toEqual([join(directory, 'bundle/public/entry-public-document.js')])
  })

  it('writes the public graph for the budget beside the client graph', async () => {
    const { deps } = setup()
    await buildPublicDocuments(deps)
    const written = JSON.parse(await readFile(join(deps.web, 'node_modules/.cache/videoq-javascript-graph-public.json'), 'utf8'))
    expect(written.chunks.map((item: { file: string }) => item.file)).toEqual(['assets/public-a.js'])
  })

  it('fails when the browser script build has no entry', async () => {
    await expect(buildPublicDocuments(setup([asset]).deps)).rejects.toThrow('Missing public document script')
  })

  it('renders and writes a static document under the page path', async () => {
    const { deps } = setup()
    const documents = await buildPublicDocuments(deps)
    expect(documents.handles('/guides')).toBe(true)
    expect(documents.handles('/dashboard')).toBe(false)
    expect(await documents.render('/guides', 'ja')).toBe('<h1>/guides ja</h1>')
    await documents.write('<html><head></head><body><div id="root"></div></body></html>', '/guides', 'en', '/en/guides.html', '<h1>x</h1>')
    const html = await readFile(join(deps.dist, 'en/guides.html'), 'utf8')
    expect(html).toContain('<script type="module" src="/assets/public-a.js"></script>')
    expect(html).toContain('<h1>x</h1>')
  })
})

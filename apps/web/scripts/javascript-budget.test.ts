import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
// @ts-expect-error -- plain .mjs build helper without type declarations
import { loadGraph, mergeGraphs } from './javascript-budget.mjs'

const graph = (...files: string[]) => ({ schemaVersion: 1, chunks: files.map(file => ({ file, imports: [], modules: [] })) })

describe('mergeGraphs', () => {
  it('concatenates the chunks of every graph in order', () => {
    const merged = mergeGraphs([graph('a.js'), graph('public.js')])
    expect(merged.schemaVersion).toBe(1)
    expect(merged.chunks.map((chunk: { file: string }) => chunk.file)).toEqual(['a.js', 'public.js'])
  })

  it.each([
    ['a missing schemaVersion', { chunks: [] }],
    ['an unknown schemaVersion', { schemaVersion: 2, chunks: [] }],
    ['missing chunks', { schemaVersion: 1 }],
    ['a null graph', null],
  ])('rejects %s', (_name, bad) => {
    expect(() => mergeGraphs([graph('a.js'), bad])).toThrow('Unsupported graph schema')
  })

  it('rejects a chunk file that appears in two graphs', () => {
    expect(() => mergeGraphs([graph('a.js', 'x.js'), graph('x.js')])).toThrow('Duplicate JavaScript chunk across graphs: x.js')
  })
})

describe('loadGraph', () => {
  let directory: string
  beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'videoq-js-graph-')) })
  afterEach(async () => { await rm(directory, { recursive: true, force: true }) })
  const write = (name: string, content: unknown) => writeFile(join(directory, name), typeof content === 'string' ? content : JSON.stringify(content))

  it('reads the client graph alone when no public graph was written', async () => {
    await write('videoq-javascript-graph.json', graph('a.js'))
    expect((await loadGraph(directory)).chunks).toHaveLength(1)
  })

  it('merges the public graph when present', async () => {
    await write('videoq-javascript-graph.json', graph('a.js'))
    await write('videoq-javascript-graph-public.json', graph('public.js'))
    expect((await loadGraph(directory)).chunks.map((chunk: { file: string }) => chunk.file)).toEqual(['a.js', 'public.js'])
  })

  it('fails when the client graph is missing', async () => {
    await expect(loadGraph(directory)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rethrows errors other than a missing public graph', async () => {
    await write('videoq-javascript-graph.json', graph('a.js'))
    await write('videoq-javascript-graph-public.json', '{ not json')
    await expect(loadGraph(directory)).rejects.toThrow(SyntaxError)
  })

  it('rejects a public graph with a bad schema', async () => {
    await write('videoq-javascript-graph.json', graph('a.js'))
    await write('videoq-javascript-graph-public.json', {})
    await expect(loadGraph(directory)).rejects.toThrow('Unsupported graph schema')
  })
})

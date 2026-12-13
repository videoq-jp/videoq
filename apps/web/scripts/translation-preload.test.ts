import { describe, expect, it } from 'vitest'
// @ts-expect-error -- plain .mjs build helper without type declarations
import { englishPreloadTag, englishTranslationChunkFile, withEnglishPreload } from './translation-preload.mjs'

const graphWith = (...chunks: { file: string; modules: string[] }[]) => ({ chunks })
const EN = 'src/i18n/locales/en/translation.json'

describe('englishTranslationChunkFile', () => {
  it('returns the one chunk that holds the English translation', () => {
    const graph = graphWith({ file: 'assets/index-a.js', modules: ['src/main.tsx'] }, { file: 'assets/translation-b.js', modules: [EN] })
    expect(englishTranslationChunkFile(graph)).toBe('assets/translation-b.js')
  })

  it('fails when no chunk holds it, so a changed bundle layout cannot silently drop the preload', () => {
    expect(() => englishTranslationChunkFile(graphWith({ file: 'assets/index-a.js', modules: [] }))).toThrow('got 0')
  })

  it('fails when the English translation is split across chunks', () => {
    const graph = graphWith({ file: 'assets/a.js', modules: [EN] }, { file: 'assets/b.js', modules: [EN] })
    expect(() => englishTranslationChunkFile(graph)).toThrow('got 2')
  })
})

describe('withEnglishPreload', () => {
  const tag = englishPreloadTag('assets/translation-b.js')

  it('builds a crossorigin modulepreload link from the chunk file', () => {
    expect(tag).toBe('<link rel="modulepreload" crossorigin href="/assets/translation-b.js">')
  })

  it('puts the preload at the end of <head>', () => {
    const html = withEnglishPreload('<html><head><title>t</title></head><body></body></html>', tag, '/en/')
    expect(html).toContain(`${tag}\n  </head>`)
    expect(html.indexOf(tag)).toBeLessThan(html.indexOf('<body>'))
  })

  it('does not treat "$&" in the preload as a replacement pattern', () => {
    const html = withEnglishPreload('<head></head>', '<link href="/a$&b.js">', '/en/')
    expect(html).toContain('<link href="/a$&b.js">')
  })

  it('fails loudly when the page has no <head> to preload from', () => {
    expect(() => withEnglishPreload('<body></body>', tag, '/en/pricing')).toThrow('/en/pricing')
  })
})

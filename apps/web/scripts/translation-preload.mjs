// English is its own chunk (Japanese ships with the entry), so prerendered English
// pages preload it from their HTML. Kept free of side effects so the build script
// and its tests share one implementation.
import { readFile } from 'node:fs/promises';

const ENGLISH_TRANSLATION_MODULE = 'src/i18n/locales/en/translation.json';

/** The single chunk file that holds the English translation, from the bundle graph. */
export function englishTranslationChunkFile(graph) {
  const chunks = graph.chunks.filter(chunk => chunk.modules.includes(ENGLISH_TRANSLATION_MODULE));
  if (chunks.length !== 1) throw new Error(`Expected one English translation chunk, got ${chunks.length}`);
  return chunks[0].file;
}

export function englishPreloadTag(file) {
  return `<link rel="modulepreload" crossorigin href="/${file}">`;
}

/** Adds the preload to an English page's <head>; fails loudly if it could not be placed. */
export function withEnglishPreload(html, preloadTag, url) {
  if (!html.includes('</head>')) throw new Error(`Prerendered ${url} has no </head> to preload from`);
  const result = html.replace('</head>', () => `  ${preloadTag}\n  </head>`);
  if (!result.includes(preloadTag)) throw new Error(`Prerendered ${url} lost its translation preload`);
  return result;
}

/** Reads the bundle graph that vite.config.ts writes and returns the English preload tag. */
export async function loadEnglishPreloadTag(graphPath) {
  const graph = JSON.parse(await readFile(graphPath, 'utf8'));
  return englishPreloadTag(englishTranslationChunkFile(graph));
}

/** One prerendered page: the app template with the page body, plus the English preload on English pages. */
export function assemblePage({ template, root, body, locale, url, englishPreload }) {
  const html = template.replace(root, () => `<div id="root">${body}</div>`).replace(/\s*<noscript>[\s\S]*?<\/noscript>/, '');
  return locale === 'en' ? withEnglishPreload(html, englishPreload, url) : html;
}

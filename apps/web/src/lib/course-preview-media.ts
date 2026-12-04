/** Resolve API media paths without browser globals so SSR and SPA agree. */
export function coursePreviewMediaUrl(file: string, apiBase: string): string {
  if (/^https?:\/\//.test(file)) return file;
  if (/^https?:\/\//.test(apiBase)) return new URL(file, `${apiBase.replace(/\/$/, '')}/`).href;
  return file.startsWith('/') ? file : `${apiBase.replace(/\/$/, '')}/${file}`;
}

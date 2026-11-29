/** Capabilities supplied by Node or Workers; no platform binding is serialized. */
export interface RendererRuntime {
  publicOrigin?: string
  apiOrigin: string
  fetchApi: (request: Request) => Promise<Response>
  release: string
  environment: string
  publicDocument?: (request: Request) => Promise<Response>
}

export function requestLocale(url: string): 'ja' | 'en' {
  try { return decodeURIComponent(new URL(url).pathname.split('/')[1]) === 'en' ? 'en' : 'ja' }
  catch { return 'ja' }
}

export function unlocalizedPath(url: string): string {
  const pathname = new URL(url).pathname.replace(/\.rsc$/, '') || '/'
  return pathname.replace(/^\/(?:en|ja)(?=\/|$)/, '') || '/'
}

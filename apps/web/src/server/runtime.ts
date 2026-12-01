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

export function documentPathname(url: string): string {
  // React Router encodes directory documents as /_.rsc (including /en/_.rsc).
  const pathname = new URL(url).pathname.replace(/\/_\.rsc$/, '/').replace(/\.rsc$/, '') || '/'
  return pathname.replace(/\/+$/, '') || '/'
}

export function unlocalizedPath(url: string): string {
  const pathname = documentPathname(url)
  const prefix = pathname.split('/')[1]
  let decoded: string
  try { decoded = decodeURIComponent(prefix) } catch { return pathname }
  // Match requestLocale without decoding course IDs, encoded slashes or paths.
  return decoded === 'en' || decoded === 'ja' ? pathname.slice(prefix.length + 1) || '/' : pathname
}

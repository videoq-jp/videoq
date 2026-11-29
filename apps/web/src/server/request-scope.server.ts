import { AsyncLocalStorage } from 'node:async_hooks'
import { createTRPCClient, httpBatchLink } from '@trpc/client'
import type { AppRouter } from '@videoq/trpc'
import { requestLocale, type RendererRuntime } from './runtime'

export interface RenderSession { user: { id: string }; session: { expiresAt: string } }

async function sessionJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader()
  if (!reader) throw new Response(null, { status: 503 })
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 64 * 1024) {
        await reader.cancel()
        throw new Response(null, { status: 503 })
      }
      chunks.push(value)
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown
  } catch { throw new Response(null, { status: 503 }) }
  finally { reader.releaseLock() }
}

export function createRequestScope(request: Request, runtime: RendererRuntime) {
  const locale = requestLocale(request.url)
  const apiOrigin = new URL(runtime.apiOrigin)
  if (!['https:', 'http:'].includes(apiOrigin.protocol) || apiOrigin.username || apiOrigin.password) throw new Error('Invalid renderer API origin')
  const cookie = request.headers.get('Cookie')
  const send = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input), apiOrigin)
    if (url.origin !== apiOrigin.origin || !url.pathname.startsWith('/api/')) throw new Error('Renderer API destination is not allowed')
    const headers = new Headers(init?.headers)
    // Only this request's credentials/locale; never arbitrary browser headers.
    headers.set('Accept-Language', locale)
    if (cookie) headers.set('Cookie', cookie)
    headers.set('X-VideoQ-Request-Id', requestId)
    return runtime.fetchApi(new Request(url, { ...init, headers,
      signal: AbortSignal.any([request.signal, init?.signal ?? request.signal, AbortSignal.timeout(15000)]), redirect: 'manual' }))
  }
  const requestId = crypto.randomUUID()
  const rpc = createTRPCClient<AppRouter>({ links: [httpBatchLink({ url: new URL('/api/trpc', apiOrigin).href, fetch: send })] })
  let sessionPromise: Promise<RenderSession | null> | undefined
  const session = () => sessionPromise ??= (async () => {
    const response = await send('/api/auth/get-session').catch(() => { throw new Response(null, { status: 503 }) })
    if (!response.ok) {
      await response.body?.cancel()
      if (response.status === 401) return null
      throw new Response(null, { status: response.status === 403 ? 403 : 503 })
    }
    const value = await sessionJson(response)
    if (value === null) return null
    if (typeof value !== 'object' || !('user' in value) || !('session' in value)) throw new Response(null, { status: 503 })
    const user = value.user; const data = value.session
    if (!user || typeof user !== 'object' || !('id' in user) || typeof user.id !== 'string' ||
      !data || typeof data !== 'object' || !('expiresAt' in data) || typeof data.expiresAt !== 'string') throw new Response(null, { status: 503 })
    if (!(Date.parse(data.expiresAt) > Date.now())) return null
    return { user: { id: user.id }, session: { expiresAt: data.expiresAt } }
  })()
  const values = new Map<symbol, Promise<unknown>>()
  const memo = <T>(key: symbol, read: () => Promise<T>): Promise<T> => {
    if (!values.has(key)) values.set(key, read())
    return values.get(key) as Promise<T>
  }
  return { request, runtime, requestId, locale, rpc, session, memo }
}

const storage = new AsyncLocalStorage<ReturnType<typeof createRequestScope>>()
export const withRequestScope = <T>(scope: ReturnType<typeof createRequestScope>, execute: () => T): T => storage.run(scope, execute)
export function requestScope() {
  const scope = storage.getStore()
  if (!scope) throw new Error('Renderer called without request scope')
  return scope
}

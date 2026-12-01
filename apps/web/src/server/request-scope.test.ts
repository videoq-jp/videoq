import { describe, expect, it, vi } from 'vitest'
import { createRequestScope, requestScope, withRequestScope } from './request-scope.server'
import type { RendererRuntime } from './runtime'

const runtime = (fetchApi: RendererRuntime['fetchApi']): RendererRuntime => ({
  apiOrigin: 'https://api.example.test', fetchApi, release: 'test', environment: 'test',
})
const sessionResponse = (id: string) => Response.json({
  user: { id, email: `${id}@example.test` },
  session: { expiresAt: '2099-01-01T00:00:00Z', token: 'never-serialize' },
})

describe('renderer request scope', () => {
  it('isolates credentials, locale and memoized sessions across concurrent requests', async () => {
    const fetchApi = vi.fn(async (request: Request) => {
      await Promise.resolve()
      const id = request.headers.get('Cookie')!
      expect(request.headers.get('Authorization')).toBeNull()
      expect(request.headers.get('X-Browser-Only')).toBeNull()
      expect(request.headers.get('Accept-Language')).toBe(id === 'alice' ? 'en' : 'ja')
      return sessionResponse(id)
    })
    const results = await Promise.all(['alice', 'bob'].map(async (id) => {
      const scope = createRequestScope(new Request(`https://web.example.test/${id === 'alice' ? 'en/' : ''}videos`, {
        headers: { Cookie: id, Authorization: 'browser-secret', 'X-Browser-Only': 'private' },
      }), runtime(fetchApi))
      return withRequestScope(scope, async () => {
        await Promise.resolve()
        expect(requestScope()).toBe(scope)
        const [first, second] = await Promise.all([scope.session(), scope.session()])
        expect(first).toBe(second)
        return first
      })
    }))
    expect(fetchApi).toHaveBeenCalledTimes(2)
    expect(results.map((value) => value?.user.id)).toEqual(['alice', 'bob'])
    expect(JSON.stringify(results)).not.toContain('never-serialize')
    expect(() => requestScope()).toThrow('without request scope')
  })

  it.each([401, 403, 500, 302])('handles authentication upstream status %s', async (status) => {
    const scope = createRequestScope(new Request('https://web.example.test/videos'), runtime(async () => new Response(null, { status })))
    if (status === 401) expect(await scope.session()).toBeNull()
    else await expect(scope.session()).rejects.toMatchObject({ status: status === 403 ? 403 : 503 })
  })

  it('does not authenticate an expired session', async () => {
    const scope = createRequestScope(new Request('https://web.example.test/videos'), runtime(async () => Response.json({
      user: { id: 'alice' }, session: { expiresAt: '2000-01-01T00:00:00Z' },
    })))
    expect(await scope.session()).toBeNull()
  })

  it.each(['invalid json', JSON.stringify({ ignored: 'x'.repeat(65536) })])('rejects malformed or oversized session data', async (body) => {
    const scope = createRequestScope(new Request('https://web.example.test/videos'), runtime(async () => new Response(body)))
    await expect(scope.session()).rejects.toMatchObject({ status: 503 })
  })
  it('returns service unavailable on authentication transport failure', async () => {
    const scope = createRequestScope(new Request('https://web.example.test/videos'), runtime(async () => { throw new TypeError('private connection failure') }))
    await expect(scope.session()).rejects.toMatchObject({ status: 503 })
  })
})

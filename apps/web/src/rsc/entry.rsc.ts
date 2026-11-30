import defaultEntry from '@react-router/dev/config/default-rsc-entries/entry.rsc'
import { createRequestScope, withRequestScope } from '../server/request-scope.server'
import type { RendererRuntime } from '../server/runtime'

export default {
  async fetch(request: Request, runtime: RendererRuntime): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
    const scope = createRequestScope(request, runtime)
    return withRequestScope(scope, async () => {
      const url = new URL(request.url)
      if ((url.pathname === '/' || url.pathname === '/en/') && runtime.publicDocument && !await scope.session()) return runtime.publicDocument(request)
      const response = await defaultEntry.fetch(request)
      response.headers.set('X-VideoQ-Release', runtime.release)
      response.headers.set('X-Request-Id', scope.requestId)
      return response
    })
  },
}

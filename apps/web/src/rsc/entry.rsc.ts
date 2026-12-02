import { personalizedPublicDocument } from '../server/public-document.server'
import { isPersonalizablePublicDocument } from '../../scripts/runtime-security.mjs'
import { pricingResponse } from '../server/pricing.server'
import defaultEntry from '@react-router/dev/config/default-rsc-entries/entry.rsc'
import { createRequestScope, withRequestScope } from '../server/request-scope.server'
import type { RendererRuntime } from '../server/runtime'

export default {
  async fetch(request: Request, runtime: RendererRuntime): Promise<Response> {
    const pricing = /^\/(?:en\/)?pricing(?:\/(?:checkout|portal))?$/.test(new URL(request.url).pathname)
    if (!pricing && request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
    const scope = createRequestScope(request, runtime)
    return withRequestScope(scope, async () => {
      if (pricing) return pricingResponse()
      const url = new URL(request.url)
      if (isPersonalizablePublicDocument(url.pathname)) return personalizedPublicDocument()
      if ((url.pathname === '/' || url.pathname === '/en/') && runtime.publicDocument && !await scope.session()) return runtime.publicDocument(request)
      const response = await defaultEntry.fetch(request)
      response.headers.set('X-VideoQ-Release', runtime.release)
      response.headers.set('X-Request-Id', scope.requestId)
      return response
    })
  },
}

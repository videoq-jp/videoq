import { createFromReadableStream } from '@vitejs/plugin-rsc/ssr'
import { renderToReadableStream } from 'react-dom/server.edge'
import { unstable_routeRSCServerRequest as routeRSCServerRequest, unstable_RSCStaticRouter as RSCStaticRouter } from 'react-router'
import rules from '../../public/_headers?raw'
import { assetRecoveryScript } from '../server/asset-recovery'
import recoverySource from '../server/asset-recovery.browser.js?raw'

export async function generateHTML(request: Request, serverResponse: Response): Promise<Response> {
  const nonce = crypto.randomUUID()
  const response = await routeRSCServerRequest({
    request, serverResponse, createFromReadableStream, nonce,
    async renderHTML(getPayload, options) {
      const payload = await getPayload()
      const entry = await import.meta.viteRsc.loadBootstrapScriptContent('index')
      const version = payload.type === 'render' ? payload.clientVersion ?? 'unknown' : 'unknown'
      const locale = new URL(request.url).pathname.startsWith('/en/') ? 'en' : 'ja'
      const bootstrapScriptContent = `const __videoqRecover=${assetRecoveryScript(version, locale, recoverySource)};${entry}.catch(__videoqRecover)`
      return renderToReadableStream(<RSCStaticRouter getPayload={getPayload} nonce={options.nonce} />, {
        ...options, bootstrapScriptContent, formState: payload.type === 'render' ? payload.formState : undefined, signal: request.signal,
      })
    },
  })
  for (const [, key, value] of rules.matchAll(/^[ \t]+([^:\r\n]+):[ \t]*(.+)$/gm)) response.headers.set(key.trim(), value.trim())
  if (response.headers.get('Content-Type')?.includes('text/html')) {
    const policy = response.headers.get('Content-Security-Policy')!
    response.headers.set('Content-Security-Policy', policy.replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`))
  } else if (new URL(request.url).pathname.endsWith('.rsc')) response.headers.set('Content-Type', 'text/x-component; charset=utf-8')
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  response.headers.delete('Content-Length')
  return response
}

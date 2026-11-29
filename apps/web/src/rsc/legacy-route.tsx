import { redirect, isRouteErrorResponse } from 'react-router'
import { requestScope } from '../server/request-scope.server'
import { documentPathname, unlocalizedPath } from '../server/runtime'
import { isPublicAuthPath } from '../lib/authConfig'
import { isKnownPath } from '../lib/seo'
import { resolveFirstByteCopy } from '../lib/pageCopy'
import { LegacyApp } from './LegacyApp'
import { checkedQuery } from '../server/query.server'
import { dashboardData } from '../server/dashboard.server'
import { ServerDashboard } from './ServerDashboard'

export async function loader() {
  const scope = requestScope()
  const path = unlocalizedPath(scope.request.url)
  if (!isKnownPath(path)) throw new Response(null, { status: 404 })
  if (path === '/') {
    if (!await scope.session()) throw redirect(scope.locale === 'en' ? '/en/' : '/', { headers: { 'X-Remix-Reload-Document': 'true' } })
    if (scope.locale === 'ja' && /(?:^|;\s*)videoq\.locale=en(?:;|$)/.test(scope.request.headers.get('Cookie') ?? '')) throw redirect('/en/')
    await dashboardData()
  }
  if (!isPublicAuthPath(path)) {
    if (!await scope.session()) {
      const login = scope.locale === 'en' ? '/en/login' : '/login'
      const current = new URL(scope.request.url)
      throw redirect(`${login}?next=${encodeURIComponent(documentPathname(current.href) + current.search)}`)
    }
    if (path === '/admin' && !(await checkedQuery(scope.rpc.account.me.query())).is_admin) throw new Response(null, { status: 403 })
  }
  const share = path.match(/^\/share\/([^/]+)$/)
  if (share) await checkedQuery(scope.rpc.courses.shared.query({ slug: decodeURIComponent(share[1]) }))
  const copy = resolveFirstByteCopy(scope.locale, path)
  return { locale: scope.locale, title: copy.title, description: copy.description }
}

export function meta({ data }: { data?: { title: string; description: string } }) {
  return data ? [{ title: data.title }, { name: 'description', content: data.description }] : [{ title: 'VideoQ' }]
}

export function ServerComponent() {
  return unlocalizedPath(requestScope().request.url) === '/' ? <ServerDashboard /> : <LegacyApp locale={requestScope().locale} />
}

export function ServerErrorBoundary({ error }: { error: unknown }) {
  const { locale } = requestScope()
  const status = isRouteErrorResponse(error) ? error.status : 503
  const message = locale === 'en' ? (status === 404 ? 'Page not found' : status === 403 ? 'Access denied' : 'Temporarily unavailable')
    : status === 404 ? 'ページが見つかりません' : status === 403 ? 'アクセスできません' : '現在ご利用いただけません'
  return <main><h1>{message}</h1><a href={locale === 'en' ? '/en/' : '/'}>{locale === 'en' ? 'Home' : 'ホーム'}</a></main>
}

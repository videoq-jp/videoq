import { redirect } from 'react-router'
import { requestScope } from '../server/request-scope.server'
import { documentPathname, unlocalizedPath } from '../server/runtime'
import { isPublicAuthPath } from '../lib/authConfig'
import { isKnownPath } from '../lib/seo'
import { resolveFirstByteCopy } from '../lib/pageCopy'
import { checkedQuery } from '../server/query.server'
import { sharedCourseData } from '../server/shared-course.server'
export { ServerErrorBoundary } from './RouteError'

export async function loader() {
  const scope = requestScope()
  const path = unlocalizedPath(scope.request.url)
  if (!isKnownPath(path)) throw new Response(null, { status: 404 })
  if (!isPublicAuthPath(path)) {
    if (!await scope.session()) {
      const login = scope.locale === 'en' ? '/en/login' : '/login'
      const current = new URL(scope.request.url)
      throw redirect(`${login}?next=${encodeURIComponent(documentPathname(current.href) + current.search)}`)
    }
    if (path === '/admin' && !(await checkedQuery(scope.rpc.account.me.query())).is_admin) throw new Response(null, { status: 403 })
  }
  const share = path.match(/^\/share\/([^/]+)$/)
  if (share) await sharedCourseData()
  const copy = resolveFirstByteCopy(scope.locale, path)
  return { locale: scope.locale, title: copy.title, description: copy.description }
}

export function meta({ loaderData }: { loaderData?: { title: string; description: string } }) {
  return loaderData ? [{ title: loaderData.title }, { name: 'description', content: loaderData.description }] : [{ title: 'VideoQ' }]
}

export async function ServerComponent() {
  const { LegacyApp } = await import('./LegacyApp')
  return <LegacyApp locale={requestScope().locale} />
}

import { Links, Meta, Outlet, useLoaderData, useRevalidator } from 'react-router'
import type { ReactNode } from 'react'
import { requestScope } from '../server/request-scope.server'
import { applicationSession } from '../server/session.server'
import { SessionBoundary } from './SessionBoundary'
export { ServerErrorBoundary } from './RouteError'

export function ServerLayout({ children }: { children: ReactNode }) {
  const { locale, runtime } = requestScope()
  return <html lang={locale}><head><meta charSet="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" /><meta name="videoq-release" content={runtime.release} /><Meta /><Links /></head>
    <body>{children}</body></html>
}

export const loader = applicationSession
// A cached root identity must never authorize a new private navigation.
export function shouldRevalidate() { return true }

export default function Root() {
  const data = useLoaderData<typeof loader>()
  const { revalidate } = useRevalidator()
  return <SessionBoundary {...data} refresh={revalidate}><Outlet /></SessionBoundary>
}

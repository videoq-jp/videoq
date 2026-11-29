import { Links, Meta, Outlet } from 'react-router'
import type { ReactNode } from 'react'
import { requestScope } from '../server/request-scope.server'

export function ServerLayout({ children }: { children: ReactNode }) {
  const { locale, runtime } = requestScope()
  return <html lang={locale}><head><meta charSet="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex, nofollow" /><meta name="videoq-release" content={runtime.release} /><Meta /><Links /></head>
    <body>{children}</body></html>
}

export default function Root() { return <Outlet /> }

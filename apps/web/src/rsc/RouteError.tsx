import { isRouteErrorResponse } from 'react-router';
import { requestScope } from '../server/request-scope.server';

function errorContent(error: unknown) {
  const { locale } = requestScope();
  const status = isRouteErrorResponse(error) ? error.status : 503;
  const message = locale === 'en' ? (status === 400 ? 'Invalid request' : status === 404 ? 'Page not found' : status === 403 ? 'Access denied' : 'Temporarily unavailable')
    : status === 400 ? 'リクエストが正しくありません' : status === 404 ? 'ページが見つかりません' : status === 403 ? 'アクセスできません' : '現在ご利用いただけません';
  return <><h1>{message}</h1><a href={locale === 'en' ? '/en/' : '/'}>{locale === 'en' ? 'Home' : 'ホーム'}</a></>;
}
export function ServerErrorBoundary({ error }: { error: unknown }) { return <main>{errorContent(error)}</main>; }
export function ServerContentErrorBoundary({ error }: { error: unknown }) { return <section>{errorContent(error)}</section>; }

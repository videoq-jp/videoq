import { isRouteErrorResponse } from 'react-router';
import { requestScope } from '../server/request-scope.server';

export function ServerErrorBoundary({ error }: { error: unknown }) {
  const { locale } = requestScope();
  const status = isRouteErrorResponse(error) ? error.status : 503;
  const message = locale === 'en' ? (status === 404 ? 'Page not found' : status === 403 ? 'Access denied' : 'Temporarily unavailable')
    : status === 404 ? 'ページが見つかりません' : status === 403 ? 'アクセスできません' : '現在ご利用いただけません';
  return <main><h1>{message}</h1><a href={locale === 'en' ? '/en/' : '/'}>{locale === 'en' ? 'Home' : 'ホーム'}</a></main>;
}

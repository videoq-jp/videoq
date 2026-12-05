import { Outlet } from 'react-router';
import { requestScope } from '../server/request-scope.server';
import { documentPathname, unlocalizedPath } from '../server/runtime';
import { serverTranslations } from '../server/translations.server';
import { accountData } from '../server/account.server';
import { libraryParameters, librarySearch } from '../lib/video-library-parameters';
import { ServerAppShell } from './ServerAppShell';
export { ServerErrorBoundary } from './RouteError';

export function loader() { return null; }
export function shouldRevalidate() { return true; }

export async function ServerComponent() {
  const scope = requestScope();
  const path = unlocalizedPath(scope.request.url).toLowerCase();
  // Transitional pages still own their old layout until their own Server migration.
  if (path !== '/' && path !== '/videos' && path !== '/videos/courses') return <Outlet />;
  const canonical = scope.locale === 'en' ? (path === '/' ? '/en' : `/en${path}`) : path;
  if (documentPathname(scope.request.url) !== canonical) return <Outlet />;
  const [account, t] = await Promise.all([accountData(), serverTranslations(scope.locale)]);
  const search = path === '/videos' ? librarySearch(libraryParameters(new URL(scope.request.url).searchParams)) : path === '/videos/courses' ? new URL(scope.request.url).search : '';
  return <ServerAppShell locale={scope.locale} t={t} admin={Boolean(account.is_admin)} path={path} search={search} rawSearch={new URL(scope.request.url).search}><Outlet /></ServerAppShell>;
}

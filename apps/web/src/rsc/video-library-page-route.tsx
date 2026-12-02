import { requestScope } from '../server/request-scope.server';
import { serverVideoPage } from './ServerVideoPage';
import { libraryParameters, librarySearch } from '../lib/video-library-parameters';
import type { ShouldRevalidateFunctionArgs } from 'react-router';

export function shouldRevalidate({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  if (currentUrl.pathname.replace(/\/+$/, '') !== nextUrl.pathname.replace(/\/+$/, '')) return false;
  const key = (url: URL) => librarySearch(libraryParameters(url.searchParams), { upload: false });
  // The visible Server list refreshes on same-view navigations as well. Keep
  // retained pages fresh with it, but abandon a previous filter's fetchers.
  return key(currentUrl) === key(nextUrl);
}

type AppendResponse = Awaited<ReturnType<typeof serverVideoPage>> | { ok: false; base: string };
export async function loader(): Promise<{ append: AppendResponse }> {
  const base = new URL(requestScope().request.url).searchParams.get('_append');
  if (!base || !/^[a-f0-9-]{36}$/.test(base)) throw new Response(null, { status: 400 });
  try { return { append: await serverVideoPage(base) }; }
  catch (error) {
    if (error instanceof Response && error.status < 500) throw error;
    return { append: { ok: false, base } };
  }
}
// A separate route prevents fetcher loads from patching the visible list component.
export function ServerComponent() { return null; }

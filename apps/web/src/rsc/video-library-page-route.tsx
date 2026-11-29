import { requestScope } from '../server/request-scope.server';
import { serverVideoPage } from './ServerVideoPage';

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

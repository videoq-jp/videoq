import type { ShouldRevalidateFunctionArgs } from 'react-router';
import { parseResourceId } from '@videoq/trpc/resource-id';
import { coursePageData } from '../server/course-list.server';
import { requestScope } from '../server/request-scope.server';
import { documentPathname } from '../server/runtime';
import { serverTranslations } from '../server/translations.server';
import { serverCourseRows } from './ServerCourseRows';

export function shouldRevalidate({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname.replace(/\/+$/, '') === nextUrl.pathname.replace(/\/+$/, '');
}

export async function loader() {
  const scope = requestScope();
  const url = new URL(scope.request.url);
  const canonical = `${scope.locale === 'en' ? '/en' : ''}/videos/courses/_page`;
  if (documentPathname(url.href) !== canonical) throw new Response(null, { status: 404 });
  const base = url.searchParams.get('_append');
  const page = parseResourceId(url.searchParams.get('page') ?? undefined);
  if (!base || !/^[a-f0-9-]{36}$/.test(base) || page === null) throw new Response(null, { status: 400 });
  try {
    const [model, t] = await Promise.all([coursePageData(page), serverTranslations(scope.locale)]);
    return { append: { ok: true as const, base, subject: model.subject, page, hasNext: model.hasNext, ...serverCourseRows(model.courses, scope.locale, t) } };
  } catch (error) {
    if (error instanceof Response && error.status < 500) throw error;
    return { append: { ok: false as const, base, page } };
  }
}
/** Isolated from the visible layout so fetchers cannot replace the list frame. */
export function ServerComponent() { return null; }

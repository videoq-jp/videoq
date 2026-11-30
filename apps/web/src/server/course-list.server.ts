import { data, redirectDocument } from 'react-router';
import { partitionCourseAccess } from '../application/course-editing';
import { requestScope } from './request-scope.server';
import { documentPathname, unlocalizedPath } from './runtime';
import { accountData } from './account.server';
import { checkedQuery } from './query.server';

export const COURSE_PAGE_SIZE = 24;
const key = Symbol('course-list');

/** Server-only page reads; no global cache or client DTO of course records. */
export async function coursePageData(page: number) {
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger((page - 1) * COURSE_PAGE_SIZE)) throw new Response(null, { status: 400 });
  const scope = requestScope();
  const session = await scope.session();
  if (!session) {
    const search = new URL(scope.request.url).searchParams;
    for (const key of ['_append', '_routes', 'page']) search.delete(key);
    const destination = `${scope.locale === 'en' ? '/en' : ''}/videos/courses${search.size ? `?${search}` : ''}`;
    throw redirectDocument(`${scope.locale === 'en' ? '/en' : ''}/login?next=${encodeURIComponent(destination)}`);
  }
  const result = await checkedQuery(scope.rpc.courses.list.query({ limit: COURSE_PAGE_SIZE, cursor: (page - 1) * COURSE_PAGE_SIZE }));
  return {
    subject: session.user.id, page, courses: result.data, ...partitionCourseAccess(result.data),
    hasNext: result.data.length > 0 && result.meta.offset + result.data.length < result.meta.total,
  };
}

/** Request-local initial data. Full course records stay on the server. */
export function courseListData() {
  const scope = requestScope();
  return scope.memo(key, async () => {
    const url = new URL(scope.request.url);
    const canonical = `${scope.locale === 'en' ? '/en' : ''}/videos/courses`;
    if (unlocalizedPath(url.href).toLowerCase() !== '/videos/courses') throw new Response(null, { status: 404 });
    if (documentPathname(url.href) !== canonical) throw redirectDocument(canonical + url.search);
    if (!await scope.session()) throw redirectDocument(`${scope.locale === 'en' ? '/en' : ''}/login?next=${encodeURIComponent(canonical + url.search)}`);
    const [account, page] = await Promise.all([
      accountData(),
      coursePageData(1).catch((error: unknown) => {
        if (!(error instanceof Response) || error.status !== 503) throw error;
        return null;
      }),
    ]);
    const courses = page?.courses ?? [];
    return {
      account, courses, ...partitionCourseAccess(courses),
      unavailable: page === null,
      hasNext: page?.hasNext ?? false,
    };
  });
}

export async function courseListLoader() {
  const model = await courseListData();
  const metadata = { title: requestScope().locale === 'en' ? 'Courses | VideoQ' : 'コース一覧 | VideoQ' };
  return model.unavailable ? data(metadata, { status: 503 }) : metadata;
}

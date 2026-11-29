import { data, redirectDocument } from 'react-router';
import { partitionCourseAccess } from '../application/course-editing';
import { requestScope } from './request-scope.server';
import { documentPathname, unlocalizedPath } from './runtime';
import { accountData } from './account.server';
import { checkedQuery } from './query.server';

export const COURSE_PAGE_SIZE = 24;
const key = Symbol('course-list');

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
      checkedQuery(scope.rpc.courses.list.query({ limit: COURSE_PAGE_SIZE, cursor: 0 })).catch((error: unknown) => {
        if (!(error instanceof Response) || error.status !== 503) throw error;
        return null;
      }),
    ]);
    const courses = page?.data ?? [];
    return {
      account, courses, ...partitionCourseAccess(courses),
      unavailable: page === null,
      hasNext: !!page && courses.length > 0 && page.meta.offset + courses.length < page.meta.total,
    };
  });
}

export async function courseListLoader() {
  const model = await courseListData();
  const metadata = { title: requestScope().locale === 'en' ? 'Courses | VideoQ' : 'コース一覧 | VideoQ' };
  return model.unavailable ? data(metadata, { status: 503 }) : metadata;
}

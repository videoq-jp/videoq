import { data, redirectDocument } from 'react-router';
import { parseResourceId } from '@videoq/trpc/resource-id';
import { canManageCourse } from '../application/course-access';
import { accountData } from './account.server';
import { checkedQuery } from './query.server';
import { requestScope } from './request-scope.server';
import { documentPathname, unlocalizedPath } from './runtime';
import { serverTranslations } from './translations.server';

const key = Symbol('course-detail');

/** Request-local detail reads. Course/video records stay on the server. */
export function courseDetailData() {
  const scope = requestScope();
  return scope.memo(key, async () => {
    const url = new URL(scope.request.url);
    const match = /^\/videos\/courses\/([^/]+)$/i.exec(unlocalizedPath(url.href));
    const id = parseResourceId(match?.[1]);
    if (id === null) throw new Response(null, { status: 404 });
    const canonical = `${scope.locale === 'en' ? '/en' : ''}/videos/courses/${id}`;
    if (documentPathname(url.href) !== canonical) throw redirectDocument(canonical + url.search);
    const session = await scope.session();
    if (!session) {
      const search = new URLSearchParams(url.search);
      search.delete('_routes');
      const destination = canonical + (search.size ? `?${search}` : '');
      throw redirectDocument(`${scope.locale === 'en' ? '/en' : ''}/login?next=${encodeURIComponent(destination)}`);
    }
    const [account, course] = await Promise.all([
      accountData(),
      checkedQuery(scope.rpc.courses.get.query({ id })).catch((error: unknown) => {
        if (!(error instanceof Response) || error.status !== 503) throw error;
        return null;
      }),
    ]);
    // A mismatched upstream record must never become this URL's prepared UI.
    if (course && course.id !== id) throw new Response(null, { status: 503 });
    return {
      subject: session.user.id, id, account, course,
      unavailable: course === null,
      canManage: canManageCourse(course),
      initialVideo: course?.videos?.[0] ?? null,
    };
  });
}

/** Only page metadata crosses the loader boundary; the Server Component owns data. */
export async function courseDetailLoader() {
  const model = await courseDetailData();
  const t = await serverTranslations(requestScope().locale);
  const metadata = { title: `${model.course?.name ?? t('videos.courses.title')} | VideoQ` };
  return model.unavailable ? data(metadata, { status: 503 }) : metadata;
}

import { redirectDocument } from 'react-router';
import { textValueFailure } from '@videoq/domain/text-value';
import { libraryParameters, libraryApiInput, librarySearch, LIBRARY_PAGE_SIZE } from '../lib/video-library-parameters';
import { requestScope } from '../server/request-scope.server';
import { documentPathname } from '../server/runtime';
import { checkedQuery } from '../server/query.server';
import { serverTranslations } from '../server/translations.server';
import { ServerVideoRows } from './ServerVideoRows';

export async function serverVideoPage(base: string) {
  const scope = requestScope();
  const prefix = scope.locale === 'en' ? '/en' : '';
  if (documentPathname(scope.request.url) !== `${prefix}/videos/_page`) throw new Response(null, { status: 404 });
  const query = libraryParameters(new URL(scope.request.url).searchParams);
  const session = await scope.session();
  if (!session) throw redirectDocument(`${prefix}/login?next=${encodeURIComponent(`${prefix}/videos` + librarySearch(query, { page: 1, upload: false }))}`);
  if (query.page < 2 || textValueFailure(query.q)) throw new Response(null, { status: 400 });
  const [videos, t] = await Promise.all([checkedQuery(scope.rpc.videos.list.query(libraryApiInput(query))), serverTranslations(scope.locale)]);
  return { ok: true as const, base, subject: session.user.id, page: query.page,
    filter: librarySearch(query, { page: 1, upload: false }),
    hasNext: videos.data.length > 0 && query.page * LIBRARY_PAGE_SIZE < videos.meta.total,
    items: <ServerVideoRows videos={videos.data} locale={scope.locale} t={t} /> };
}

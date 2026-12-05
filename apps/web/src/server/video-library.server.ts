import { data, redirectDocument } from 'react-router';
import { textValueFailure } from '@videoq/domain/text-value';
import { loadTagCatalog } from '../application/tag-catalog';
import { libraryApiInput, libraryParameters, librarySearch, LIBRARY_PAGE_SIZE } from '../lib/video-library-parameters';
import { requestScope } from './request-scope.server';
import { documentPathname, unlocalizedPath } from './runtime';
import { accountData } from './account.server';
import { checkedQuery } from './query.server';

const key = Symbol('video-library');
export function videoLibraryData() {
  const scope = requestScope();
  return scope.memo(key, async () => {
    const canonical = `${scope.locale === 'en' ? '/en' : ''}/videos`;
    if (unlocalizedPath(scope.request.url).toLowerCase() !== '/videos') throw new Response(null, { status: 404 });
    if (documentPathname(scope.request.url) !== canonical) throw redirectDocument(canonical + librarySearch(libraryParameters(new URL(scope.request.url).searchParams)));
    if (!await scope.session()) throw redirectDocument(`${scope.locale === 'en' ? '/en' : ''}/login?next=${encodeURIComponent(`${scope.locale === 'en' ? '/en' : ''}/videos` + new URL(scope.request.url).search)}`);
    const query = libraryParameters(new URL(scope.request.url).searchParams);
    if (textValueFailure(query.q)) throw new Response(null, { status: 400 });
    const [account, videos, statistics, tags] = await Promise.all([
      accountData(), checkedQuery(scope.rpc.videos.list.query(libraryApiInput(query))).catch((error: unknown) => {
        // Keep admission errors as route failures; a list outage belongs in the existing results frame.
        if (!(error instanceof Response) || error.status !== 503) throw error;
        return null;
      }),
      checkedQuery(scope.rpc.videos.statusCounts.query()),
      loadTagCatalog(async input => {
        const page = await checkedQuery(scope.rpc.tags.list.query(input));
        return { items: page.data, total: page.meta.total };
      }),
    ]);
    tags.sort((left, right) => left.name.localeCompare(right.name, scope.locale) || left.id - right.id);
    return { account, videos: videos ?? { data: [], meta: { total: 0, limit: LIBRARY_PAGE_SIZE, offset: (query.page - 1) * LIBRARY_PAGE_SIZE } }, statistics, tags, query, listUnavailable: videos === null };
  });
}
export async function videoLibraryLoader() {
  const model = await videoLibraryData();
  const metadata = { title: requestScope().locale === 'en' ? 'Library | VideoQ' : '動画一覧 | VideoQ' };
  return model.listUnavailable ? data(metadata, { status: 503 }) : metadata;
}

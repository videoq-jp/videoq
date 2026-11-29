import { redirectDocument } from 'react-router';
import { textValueFailure } from '@videoq/domain/text-value';
import { loadTagCatalog } from '../application/tag-catalog';
import { libraryApiInput, libraryParameters, librarySearch } from '../lib/video-library-parameters';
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
      accountData(), checkedQuery(scope.rpc.videos.list.query(libraryApiInput(query))),
      checkedQuery(scope.rpc.videos.statusCounts.query()),
      loadTagCatalog(async input => {
        const page = await checkedQuery(scope.rpc.tags.list.query(input));
        return { items: page.data, total: page.meta.total };
      }),
    ]);
    tags.sort((left, right) => left.name.localeCompare(right.name, scope.locale) || left.id - right.id);
    return { account, videos, statistics, tags, query };
  });
}
export async function videoLibraryLoader() {
  await videoLibraryData();
  return { title: requestScope().locale === 'en' ? 'Library | VideoQ' : '動画一覧 | VideoQ' };
}

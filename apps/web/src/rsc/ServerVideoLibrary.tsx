import { videoLibraryData } from '../server/video-library.server';
import { requestScope } from '../server/request-scope.server';
import { serverTranslations } from '../server/translations.server';
import { librarySearch, LIBRARY_PAGE_SIZE } from '../lib/video-library-parameters';
import { localizedPath } from '../lib/seo';
import { ErrorMessage } from '../components/auth/ErrorMessage';
import { MenuList } from '../components/ui/menu-list';
import { AppPageHeader } from '../components/layout/AppPageHeader';
import { Heading, HeadingTitle } from '../components/ui/heading';
import { ServerLibraryControls } from './ServerLibraryControls';
import { ServerLibraryAction } from './ServerLibraryAction';
import { ServerButtonLink } from './ServerButtonLink';
import { LibraryDialogsProvider } from './LibraryActions';
import { ServerVideoRows } from './ServerVideoRows';
import { LibraryResults } from './LibraryResults';

export async function ServerVideoLibrary() {
  const scope = requestScope();
  const [model, t, session] = await Promise.all([videoLibraryData(), serverTranslations(scope.locale), scope.session()]);
  if (!session) throw new Response(null, { status: 401 });
  const { query, videos, statistics, tags } = model;
  const base = localizedPath('/videos', scope.locale);
  const filtered = !!query.q || query.status !== 'all' || query.tags.length > 0;
  const empty = !model.listUnavailable && videos.meta.total === 0 && !filtered;
  const toolbar = !empty || tags.length > 0;
  const countLabels = ['all', 'completed', 'pending', 'processing', 'indexing'] as const;
  return <LibraryDialogsProvider locale={scope.locale} labels={{ upload: t('videos.list.uploadButton'), tags: t('videos.list.manageTags'), loading: t('common.messages.loading'), failure: t('common.messages.connectionFailed'), retry: t('settings.retry') }}>
    <AppPageHeader title={t('videos.list.title')} description={t('videos.list.managingCount', { count: videos.meta.total })} action={<ServerLibraryAction kind="upload" label={t('videos.list.uploadButton')} className="shrink-0" />} />
    {toolbar && <>
      <dl className="mb-10 grid grid-cols-1 border-t border-solid-gray-420 sm:grid-cols-2 lg:grid-cols-5">{countLabels.map(key => <div key={key} className="flex items-baseline justify-between gap-4 border-b border-solid-gray-200 py-4 sm:pr-6"><dt className="text-std-17N-170 text-solid-gray-700">{t(`videos.list.statsRow.${key}`)}</dt><dd className="text-std-20B-150 text-solid-gray-800">{key === 'all' ? statistics.total : statistics[key]}</dd></div>)}</dl>
      <ServerLibraryControls query={query} tags={tags} inputValue={new URL(scope.request.url).searchParams.get('q') ?? ''} t={t} />
    </>}
    <div data-results-frame className="min-h-96">
      {model.listUnavailable ? <ErrorMessage message={t('common.messages.connectionFailed')} /> : empty ? <section className="py-10">
        <Heading size="20" hasChip className="mb-3"><HeadingTitle level="h2">{t('videos.list.emptyTitle')}</HeadingTitle></Heading>
        <p className="max-w-2xl text-std-17N-170 text-solid-gray-700">{t('videos.list.emptyDescription')}</p>
        <p className="mt-1 text-std-17N-170 text-solid-gray-700">{t('videos.list.emptyFormats')}</p>
        <ServerLibraryAction kind="upload" label={t('videos.list.uploadButton')} className="mt-6" />
      </section>
        : videos.data.length === 0 ? <section className="py-10">
          <Heading size="20" hasChip className="mb-3"><HeadingTitle level="h2">{t('videos.list.noMatch')}</HeadingTitle></Heading>
          <p className="text-std-17N-170 text-solid-gray-700">{t('videos.list.noMatchHint')}</p>
          <ServerButtonLink className="mt-6" variant="outline" to={base + librarySearch(query, { q: '', status: 'all', tags: [], page: 1 })}>{t('videos.list.clearFilters')}</ServerButtonLink>
        </section>
        : null}
      <LibraryResults key={JSON.stringify([session.user.id, base, librarySearch(query, { page: 1, upload: false }), query.page])} snapshot={scope.requestId} subject={session.user.id} action={`${base}/_page`} filter={librarySearch(query, { page: 1, upload: false })} firstPage={query.page} hasNext={query.page * LIBRARY_PAGE_SIZE < videos.meta.total}
            loadingLabel={t('videos.list.loadingMore')} failureLabel={t('common.messages.connectionFailed')} retryLabel={t('settings.retry')}>
            <MenuList {...(videos.data.length ? {} : { hidden: true })} className="border-t border-solid-gray-420"><ServerVideoRows videos={videos.data} locale={scope.locale} t={t} /></MenuList>
          </LibraryResults>

    </div>

  </LibraryDialogsProvider>;
}

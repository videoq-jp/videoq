import { HomeLocalePreference } from './ApplicationLink';
import { Suspense } from 'react';
import { ServerLibraryGuide } from './ServerLibraryGuide';
import { videoLibraryData } from '../server/video-library.server';
import { requestScope } from '../server/request-scope.server';
import { serverTranslations } from '../server/translations.server';
import { librarySearch, LIBRARY_PAGE_SIZE } from '../lib/video-library-parameters';
import { localizedPath } from '../lib/seo';
import { ErrorMessage } from '../components/auth/ErrorMessage';
import { BrowseGrid } from '../components/browse/BrowseCard';
import { BrowsePageHeader } from '../components/browse/BrowsePageHeader';
import { Heading, HeadingTitle } from '../components/ui/heading';
import { ServerLibraryControls } from './ServerLibraryControls';
import { ServerLibraryAction } from './ServerLibraryAction';
import { LibraryClearLink } from './LibraryClearLink';
import { buttonVariants } from '../components/ui/button-styles';
import { cn } from '../lib/digital-agency/cn';
import { LibraryDialogsProvider, LibraryFormSlot } from './LibraryActions';
import { ServerVideoRows } from './ServerVideoRows';
import { LibraryResults } from './LibraryResults';

export async function ServerVideoLibrary() {
  const scope = requestScope();
  const [model, t, session] = await Promise.all([videoLibraryData(), serverTranslations(scope.locale), scope.session()]);
  if (!session) throw new Response(null, { status: 401 });
  const { query, videos, tags } = model;
  const base = localizedPath('/videos', scope.locale);
  const filtered = !!query.q || query.status !== 'all' || query.tags.length > 0;
  const empty = !model.listUnavailable && videos.meta.total === 0 && !filtered;
  const toolbar = !empty || tags.length > 0;
  return <LibraryDialogsProvider slotted locale={scope.locale} labels={{ upload: t('videos.list.uploadButton'), tags: t('videos.list.manageTags'), loading: t('common.messages.loading'), failure: t('common.messages.connectionFailed'), retry: t('settings.retry') }}>
    <HomeLocalePreference locale={scope.locale} path="/videos" />
    <BrowsePageHeader title={t('videos.list.title')} description={t(filtered ? 'videos.list.filteredCount' : 'videos.list.managingCount', { count: videos.meta.total })} action={<ServerLibraryAction kind="upload" label={t('videos.list.uploadButton')} className="shrink-0" />} />
    <Suspense fallback={null}><ServerLibraryGuide userId={model.account.id} /></Suspense>
    <LibraryFormSlot />
    {toolbar && <>
      <ServerLibraryControls query={query} tags={tags} inputValue={new URL(scope.request.url).searchParams.get('q') ?? ''} t={t} />
    </>}
    <div data-results-frame className="min-h-96">
      {model.listUnavailable ? <ErrorMessage iconLabel={t('common.notificationTypes.error')} message={t('common.messages.connectionFailed')} /> : empty ? <section className="py-10">
        <Heading size="20" hasChip className="mb-3"><HeadingTitle level="h2">{t('videos.list.emptyTitle')}</HeadingTitle></Heading>
        <p className="max-w-2xl text-std-17N-170 text-solid-gray-700">{t('videos.list.emptyDescription')}</p>
        <p className="mt-1 text-std-17N-170 text-solid-gray-700">{t('videos.list.emptyFormats')}</p>
        <ServerLibraryAction kind="upload" label={t('videos.list.uploadButton')} className="mt-6" secondary />
      </section>
        : videos.data.length === 0 ? <section className="py-10">
          <Heading size="20" hasChip className="mb-3"><HeadingTitle level="h2">{t('videos.list.noMatch')}</HeadingTitle></Heading>
          <p className="text-std-17N-170 text-solid-gray-700">{t('videos.list.noMatchHint')}</p>
          <LibraryClearLink className={cn(buttonVariants({ variant: 'outline', size: 'md' }), 'mt-6')} to={base + librarySearch(query, { q: '', status: 'all', tags: [], page: 1 })}>{t('videos.list.clearFilters')}</LibraryClearLink>
        </section>
        : null}
      <LibraryResults key={JSON.stringify([session.user.id, base, librarySearch(query, { page: 1, upload: false }), query.page])} snapshot={scope.requestId} subject={session.user.id} action={`${base}/_page`} filter={librarySearch(query, { page: 1, upload: false })} firstPage={query.page} hasNext={query.page * LIBRARY_PAGE_SIZE < videos.meta.total}
            loadingLabel={t('videos.list.loadingMore')} failureLabel={t('common.messages.connectionFailed')} retryLabel={t('settings.retry')}>
            <BrowseGrid hidden={!videos.data.length}><ServerVideoRows videos={videos.data} locale={scope.locale} t={t} /></BrowseGrid>
          </LibraryResults>

    </div>

  </LibraryDialogsProvider>;
}

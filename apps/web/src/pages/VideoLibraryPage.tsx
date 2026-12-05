import { revealAfterScrollSettles } from '@/lib/revealAfterScrollSettles';
import { useBrowseSearchReset } from '@/components/browse/browse-search-context';
import { updateLibrarySearch } from '@/lib/update-library-search';
import { lazy, Suspense, useMemo, useState, useCallback, useEffect, useRef, useLayoutEffect, useId } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { parseResourceId } from '@videoq/trpc/resource-id';
import { useVideos, IN_PROGRESS_STATUSES, type VideosOrdering } from '@/hooks/useVideos';
import { VideoList } from '@/components/video/VideoList';
import { BrowseProgress } from '@/components/video/BrowseProgress';
import { ErrorMessage } from '@/components/auth/ErrorMessage';
import { useAuth } from '@/hooks/useAuth';
import { useTags } from '@/hooks/useTags';
import { BrowsePageHeader } from '@/components/browse/BrowsePageHeader';
import { Button } from '@/components/ui/button';
import { SupportText } from '@/components/ui/support-text';
import { VideoLibrarySort } from '@/components/video/VideoLibrarySort';
import { VideoLibraryToolbar, LIBRARY_TOOLBAR_LABELS, type LibraryToolbarLabels } from '@/components/video/VideoLibraryToolbar';
import { Plus, Tag } from 'lucide-react';
import { Heading, HeadingTitle } from '@/components/ui/heading';
import { LibraryGettingStarted } from '@/components/home/LibraryGettingStarted';

const VideoUploadModal = lazy(() => import('@/components/video/VideoUploadModal').then(module => ({ default: module.VideoUploadModal })));

const TagManagementModal = lazy(() => import('@/components/video/TagManagementModal').then(module => ({ default: module.TagManagementModal })));

const STATUS_FILTERS = ['all', 'completed', 'processing', 'error'] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

type SortOrder = Extract<VideosOrdering, 'uploaded_at_desc' | 'uploaded_at_asc' | 'title_asc'>;
const SORT_ORDERS: SortOrder[] = ['uploaded_at_desc', 'uploaded_at_asc', 'title_asc'];

function parseStatusFilter(value: string | null): StatusFilter {
  return STATUS_FILTERS.includes(value as StatusFilter) ? (value as StatusFilter) : 'all';
}

function parseSortOrder(value: string | null): SortOrder {
  return SORT_ORDERS.includes(value as SortOrder) ? (value as SortOrder) : 'uploaded_at_desc';
}

function parseTagIds(value: string | null): number[] {
  if (!value) return [];
  const ids = value
    .split(',')
    .map(parseResourceId)
    .filter((id) => id !== null);
  return Array.from(new Set(ids)).sort((a, b) => a - b);
}

function toApiStatusFilter(statusFilter: StatusFilter): string | undefined {
  if (statusFilter === 'all') return undefined;
  if (statusFilter === 'processing') return IN_PROGRESS_STATUSES.join(',');
  return statusFilter;
}

export default function VideoLibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const browseSearch = useBrowseSearchReset();
  const selectedTagIds = useMemo(
    () => parseTagIds(searchParams.get('tags')),
    [searchParams],
  );
  const statusFilter = parseStatusFilter(searchParams.get('status'));
  const searchQuery = searchParams.get('q') ?? '';
  const toolbarRoot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const input = toolbarRoot.current?.querySelector<HTMLInputElement>('input[name=q]');
    if (input) input.value = searchQuery;
  }, [searchQuery]);
  const sortOrder = parseSortOrder(searchParams.get('ordering'));
  const apiStatusFilter = toApiStatusFilter(statusFilter);

  const updateSearchParams = useCallback(
    (updates: Record<string, string | null>, replace = false) => {
      const next = updateLibrarySearch(searchParams, updates);
      setSearchParams(next, { replace, preventScrollReset: true });
    },
    [searchParams, setSearchParams],
  );

  const {
    videos,
    isLoading,
    error,
    isFetchingNextPage,
    isFetching,
    isFetchNextPageError,
    fetchNextPage,
    refetch,
    totalCount,
    sentinelRef,
  } = useVideos({
    tagIds: selectedTagIds,
    q: searchQuery,
    status: apiStatusFilter,
    ordering: sortOrder,
  });

  const [retrying, setRetrying] = useState(false);
  const retryInFlight = useRef(false);
  const retryOutcome = useRef<'success' | 'error' | null>(null);
  const resultsFrame = useRef<HTMLDivElement>(null);
  const cancelResultReveal = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelResultReveal.current?.(), []);
  const retryButton = useRef<HTMLButtonElement>(null);
  const retryHintId = useId();
  const retryBusy = retrying || isFetching;
  const retryResults = async () => {
    if (retryInFlight.current || isFetching) return;
    retryInFlight.current = true;
    setRetrying(true);
    try {
      const result = await (isFetchNextPageError ? fetchNextPage() : refetch());
      retryOutcome.current = result && typeof result === 'object' && 'isSuccess' in result && result.isSuccess === true ? 'success' : 'error';
    } catch {
      retryOutcome.current = 'error';
    } finally {
      retryInFlight.current = false;
      setRetrying(false);
    }
  };
  useLayoutEffect(() => {
    const outcome = retryOutcome.current;
    if (retryBusy || !outcome || (outcome === 'success' && error) || (outcome === 'error' && !error)) return;
    retryOutcome.current = null;
    if (document.activeElement !== retryButton.current && document.activeElement !== document.body) return;
    if (outcome === 'success') {
      const target = resultsFrame.current;
      cancelResultReveal.current?.();
      if (target) {
        target.focus({ preventScroll: true });
        cancelResultReveal.current = revealAfterScrollSettles(target);
      }
    } else retryButton.current?.focus();
  }, [retryBusy, error]);

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isTagManagementOpen, setIsTagManagementOpen] = useState(false);
  const { t } = useTranslation();
  const { user, isLoading: userLoading } = useAuth();
  const { tags } = useTags();

  const shouldOpenModalFromQuery = searchParams.get('upload') === 'true';
  const uploadOpen = shouldOpenModalFromQuery || isUploadModalOpen;
  const [uploadHasOpened, setUploadHasOpened] = useState(uploadOpen);
  // Preserve the existing form lifetime after its first use, including URL-driven closes.
  if (uploadOpen && !uploadHasOpened) setUploadHasOpened(true);

  const handleTagToggle = useCallback((tagId: number) => {
    const nextTagIds = selectedTagIds.includes(tagId)
      ? selectedTagIds.filter((id) => id !== tagId)
      : [...selectedTagIds, tagId].sort((a, b) => a - b);
    updateSearchParams({
      tags: nextTagIds.length > 0 ? nextTagIds.join(',') : null,
    });
  }, [selectedTagIds, updateSearchParams]);

  const handleCloseModal = () => {
    setIsUploadModalOpen(false);
    if (shouldOpenModalFromQuery) {
      updateSearchParams({ upload: null });
    }
  };

  const clearFilters = () => {
    browseSearch?.();
    const input = toolbarRoot.current?.querySelector<HTMLInputElement>('input[name=q]'); if (input) input.value = '';
    updateSearchParams({ q: null, status: null, tags: null });
  };

  const isUploadDisabled = !user || userLoading;
  const hasFilters = searchQuery !== '' || statusFilter !== 'all' || selectedTagIds.length > 0;
  // Nothing to search, sort, or count yet: lead with the one useful action.
  const isLibraryEmpty = !isLoading && !error && videos.length === 0 && !hasFilters;
  // Leftover tags still need their management entry point in the toolbar.
  const showToolbar = !isLibraryEmpty || tags.length > 0;

  return (
    <>
      <BrowsePageHeader
        title={t('videos.list.title')}
        description={userLoading || isLoading ? t('videos.list.countLoading') : error && videos.length === 0 ? t('videos.list.countUnavailable') : t(hasFilters ? 'videos.list.filteredCount' : 'videos.list.managingCount', { count: totalCount })}
        action={(
          <Button
            variant="outline"
            size="md"
            data-library-action="upload"
            onClick={() => setIsUploadModalOpen(true)}
            disabled={isUploadDisabled}
            className="shrink-0"
          >
            <Plus className="w-5 h-5 mr-2" />
            {t('videos.list.uploadButton')}
          </Button>
        )}
      />

      {uploadHasOpened || uploadOpen ? (
        <Suspense fallback={uploadOpen ? <BrowseProgress label={t('common.messages.loading')} inline /> : null}>
          <VideoUploadModal inline isOpen={uploadOpen} onClose={handleCloseModal} />
        </Suspense>
      ) : null}

      {/* Mounted only while open, like CourseParticipantsDialog: otherwise the
          modal's useTags state outlives the close and a failed delete's error
          is still on screen the next time it is opened. */}
      {isTagManagementOpen ? (
        <Suspense fallback={<BrowseProgress label={t('common.messages.loading')} inline />}>
        <TagManagementModal
        inline
          isOpen={isTagManagementOpen}
          onClose={() => setIsTagManagementOpen(false)}
        />
        </Suspense>
      ) : null}

      <LibraryGettingStarted userId={user?.id} onUpload={() => setIsUploadModalOpen(true)} />

      {showToolbar && (
        <>
          <div className="contents" ref={toolbarRoot}><VideoLibraryToolbar
            labels={Object.fromEntries(LIBRARY_TOOLBAR_LABELS.map(key => [key, t(`videos.list.${key}`)])) as LibraryToolbarLabels}
            searchQuery={searchQuery} sortControl={<VideoLibrarySort value={sortOrder} labels={{ uploadedDesc: t('videos.list.sort.uploadedDesc'), uploadedAsc: t('videos.list.sort.uploadedAsc'), titleAsc: t('videos.list.sort.titleAsc') }} onChange={ordering => updateSearchParams({ ordering: ordering === 'uploaded_at_desc' ? null : ordering })} />} statusFilter={statusFilter} selectedTagIds={selectedTagIds} tags={tags}
            hiddenFields={[...searchParams].filter(([key]) => key !== 'q' && key !== 'page')}
            onSearchSubmit={q => updateSearchParams({ q })}
            onClear={clearFilters}
            onStatusChange={status => updateSearchParams({ status: status === 'all' ? null : status })}
            onTagToggle={handleTagToggle}
            tagManagement={<Button type="button" size="sm" variant="text" onClick={() => setIsTagManagementOpen(true)} className="ml-2"><Tag className="w-3.5 h-3.5 mr-1" />{t('videos.list.manageTags')}</Button>}
          /></div>
        </>
      )}

      <div ref={resultsFrame} data-results-frame role="region" aria-label={t('videos.list.resultsLabel')} tabIndex={-1} className="app-focus min-h-96 scroll-mt-[calc(var(--app-header-offset,5rem)+1rem)]">
      {isLoading && !retrying ? (
        <div className="flex min-h-96 items-center justify-center">
          <BrowseProgress label={t('common.messages.loading')} />
        </div>
      ) : error || retrying ? (
        <>
          {videos.length > 0 && <VideoList videos={videos} />}
          <div className="mt-4 space-y-4">
            <ErrorMessage iconLabel={t('common.notificationTypes.error')} message={t('videos.list.loadFailed')} />
            {retryBusy && <SupportText id={retryHintId}>{t('common.labels.retryUnavailable')}</SupportText>}
            <Button ref={retryButton} type="button" variant="outline" aria-disabled={retryBusy || undefined} aria-busy={retryBusy} aria-describedby={retryBusy ? retryHintId : undefined} onClick={() => { void retryResults(); }}>
              {t(retryBusy ? 'common.messages.loading' : 'settings.retry')}
            </Button>
          </div>
        </>
      ) : isLibraryEmpty ? (
        <section className="py-10">
          <Heading size="20" hasChip className="mb-3">
            <HeadingTitle level="h2">{t('videos.list.emptyTitle')}</HeadingTitle>
          </Heading>
          <p className="max-w-2xl text-std-17N-170 text-solid-gray-700">{t('videos.list.emptyDescription')}</p>
          <p className="mt-1 text-std-17N-170 text-solid-gray-700">{t('videos.list.emptyFormats')}</p>
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => setIsUploadModalOpen(true)}
            disabled={isUploadDisabled}
            className="mt-6"
          >
            <Plus className="w-5 h-5 mr-2" />
            {t('videos.list.uploadButton')}
          </Button>
        </section>
      ) : videos.length === 0 && hasFilters ? (
        <section className="py-10">
          <Heading size="20" hasChip className="mb-3">
            <HeadingTitle level="h2">{t('videos.list.noMatch')}</HeadingTitle>
          </Heading>
          <p className="text-std-17N-170 text-solid-gray-700">{t('videos.list.noMatchHint')}</p>
          <Button
            type="button"
            variant="outline"
            size="md"
            className="mt-6"
            onClick={clearFilters}
          >
            {t('videos.list.clearFilters')}
          </Button>
        </section>
      ) : (
        <>
          <VideoList videos={videos} />

          <div ref={sentinelRef} data-testid="infinite-scroll-sentinel" />

          {isFetchingNextPage && (
            <div className="flex justify-center mt-4">
              <span className="text-std-17N-170 text-solid-gray-600">{t('videos.list.loadingMore')}</span>
            </div>
          )}
        </>
      )}

      </div>




    </>
  );
}

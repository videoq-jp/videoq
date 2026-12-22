import { useMemo, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { parseResourceId } from '@videoq/trpc/resource-id';
import { useVideos, IN_PROGRESS_STATUSES, type VideosOrdering } from '@/hooks/useVideos';
import { useVideoStatusCounts } from '@/hooks/useVideoStats';
import { VideoUploadModal } from '@/components/video/VideoUploadModal';
import { VideoList } from '@/components/video/VideoList';
import { TagManagementModal } from '@/components/video/TagManagementModal';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { useAuth } from '@/hooks/useAuth';
import { AuthUnavailableNotice } from '@/components/common/AuthUnavailableNotice';
import { useTags } from '@/hooks/useTags';
import { AppPageHeader } from '@/components/layout/AppPageHeader';
import { Button } from '@/components/ui/button';
import { VideoLibrarySort } from '@/components/video/VideoLibrarySort';
import { VideoLibraryToolbar, LIBRARY_TOOLBAR_LABELS, type LibraryToolbarLabels } from '@/components/video/VideoLibraryToolbar';
import { Plus, Tag } from 'lucide-react';
import { Heading, HeadingTitle } from '@/components/ui/heading';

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
  const selectedTagIds = useMemo(
    () => parseTagIds(searchParams.get('tags')),
    [searchParams],
  );
  const statusFilter = parseStatusFilter(searchParams.get('status'));
  const searchQuery = searchParams.get('q') ?? '';
  const sortOrder = parseSortOrder(searchParams.get('ordering'));
  const apiStatusFilter = toApiStatusFilter(statusFilter);

  const updateSearchParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams);
      Object.entries(updates).forEach(([key, value]) => {
        if (value === null || value === '') {
          next.delete(key);
          return;
        }
        next.set(key, value);
      });
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const {
    videos,
    isLoading,
    error,
    isFetchingNextPage,
    totalCount,
    sentinelRef,
  } = useVideos({
    tagIds: selectedTagIds,
    q: searchQuery,
    status: apiStatusFilter,
    ordering: sortOrder,
  });

  const { stats } = useVideoStatusCounts();
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isTagManagementOpen, setIsTagManagementOpen] = useState(false);
  const { t } = useTranslation();
  const auth = useAuth();
  const { tags } = useTags();

  const shouldOpenModalFromQuery = searchParams.get('upload') === 'true';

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

  const isUploadDisabled = auth.status !== 'authenticated';
  const hasFilters = searchQuery !== '' || statusFilter !== 'all' || selectedTagIds.length > 0;
  // Nothing to search, sort, or count yet: lead with the one useful action.
  const isLibraryEmpty = !isLoading && !error && videos.length === 0 && !hasFilters;
  // Leftover tags still need their management entry point in the toolbar.
  const showToolbar = !isLibraryEmpty || tags.length > 0;

  const statsItems = [
    { label: t('videos.list.statsRow.all'), value: stats.total },
    { label: t('videos.list.statsRow.completed'), value: stats.completed },
    { label: t('videos.list.statsRow.pending'), value: stats.pending },
    { label: t('videos.list.statsRow.processing'), value: stats.processing },
    { label: t('videos.list.statsRow.indexing'), value: stats.indexing },
  ];

  return (
    <>
      <AppPageHeader
        title={t('videos.list.title')}
        description={t('videos.list.managingCount', { count: totalCount })}
        action={(
          <Button
            variant="solid"
            size="md"
            onClick={() => setIsUploadModalOpen(true)}
            disabled={isUploadDisabled}
            className="shrink-0"
          >
            <Plus className="w-5 h-5 mr-2" />
            {t('videos.list.uploadButton')}
          </Button>
        )}
      />

      {auth.status === 'unavailable' && <AuthUnavailableNotice className="mb-8" onRetry={auth.retry} />}

      {showToolbar && (
        <>
          <dl className="mb-10 grid grid-cols-1 border-t border-solid-gray-420 sm:grid-cols-2 lg:grid-cols-5">
            {statsItems.map(({ label, value }) => (
              <div
                key={label}
                className="flex items-baseline justify-between gap-4 border-b border-solid-gray-200 py-4 sm:pr-6"
              >
                <dt className="text-std-17N-170 text-solid-gray-700">{label}</dt>
                <dd className="text-std-20B-150 text-solid-gray-800">{value}</dd>
              </div>
            ))}
          </dl>

          <VideoLibraryToolbar
            labels={Object.fromEntries(LIBRARY_TOOLBAR_LABELS.map(key => [key, t(`videos.list.${key}`)])) as LibraryToolbarLabels}
            searchQuery={searchQuery} sortControl={<VideoLibrarySort value={sortOrder} labels={{ uploadedDesc: t('videos.list.sort.uploadedDesc'), uploadedAsc: t('videos.list.sort.uploadedAsc'), titleAsc: t('videos.list.sort.titleAsc') }} onChange={ordering => updateSearchParams({ ordering: ordering === 'uploaded_at_desc' ? null : ordering })} />} statusFilter={statusFilter} selectedTagIds={selectedTagIds} tags={tags}
            onSearchChange={q => updateSearchParams({ q })}
            onStatusChange={status => updateSearchParams({ status: status === 'all' ? null : status })}
            onTagToggle={handleTagToggle}
            tagManagement={<Button type="button" size="sm" variant="text" onClick={() => setIsTagManagementOpen(true)} className="ml-2"><Tag className="w-3.5 h-3.5 mr-1" />{t('videos.list.manageTags')}</Button>}
          />
        </>
      )}

      <div data-results-frame className="min-h-96">
      {isLoading ? (
        <div className="flex min-h-96 items-center justify-center">
          <LoadingSpinner />
        </div>
      ) : error ? (
        <ErrorMessage message={error} />
      ) : isLibraryEmpty ? (
        <section className="py-10">
          <Heading size="20" hasChip className="mb-3">
            <HeadingTitle level="h2">{t('videos.list.emptyTitle')}</HeadingTitle>
          </Heading>
          <p className="max-w-2xl text-std-17N-170 text-solid-gray-700">{t('videos.list.emptyDescription')}</p>
          <p className="mt-1 text-std-17N-170 text-solid-gray-700">{t('videos.list.emptyFormats')}</p>
          <Button
            type="button"
            variant="solid"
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
            onClick={() => updateSearchParams({ q: null, status: null, tags: null })}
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

      <VideoUploadModal
        isOpen={shouldOpenModalFromQuery || isUploadModalOpen}
        onClose={handleCloseModal}
      />

      {/* Mounted only while open, like CourseParticipantsDialog: otherwise the
          modal's useTags state outlives the close and a failed delete's error
          is still on screen the next time it is opened. */}
      {isTagManagementOpen ? (
        <TagManagementModal
          isOpen={isTagManagementOpen}
          onClose={() => setIsTagManagementOpen(false)}
        />
      ) : null}
    </>
  );
}

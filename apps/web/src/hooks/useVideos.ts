import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Video, VideoListItem as VideoListType, VideoStatus } from '@videoq/trpc';
import { useAuth } from '@/hooks/useAuth';
import { trpc } from '@/lib/trpc';
import { useInfiniteScroll } from './useInfiniteScroll';

const PAGE_SIZE = 24;

export const IN_PROGRESS_STATUSES: VideoStatus[] = ['pending', 'processing', 'indexing', 'uploading'];

export type VideosOrdering = 'uploaded_at_desc' | 'uploaded_at_asc' | 'title_asc' | 'title_desc';

interface UseVideosParams {
  enabled?: boolean;
  tagIds?: number[];
  q?: string;
  status?: string;
  ordering?: VideosOrdering;
}

/**
 * Hook to fetch video list with infinite scroll pagination
 */
interface UseVideosReturn {
  videos: VideoListType[];
  isLoading: boolean;
  error: string | null;
  hasNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
  isFetchingNextPage: boolean;
  isFetching: boolean;
  isFetchNextPageError: boolean;
  refetch: () => Promise<unknown>;
  totalCount: number;
  sentinelRef: React.RefCallback<HTMLElement>;
}

export function useVideos(params?: UseVideosParams): UseVideosReturn {
  const normalizedTagIds = params?.tagIds?.length ? params.tagIds : undefined;
  const q = params?.q?.trim() || undefined;
  const status = params?.status?.trim() || undefined;
  const ordering: VideosOrdering | undefined = params?.ordering || undefined;

  const videosQuery = useInfiniteQuery(trpc.videos.list.infiniteQueryOptions({
    tags: normalizedTagIds,
    q,
    status,
    ordering,
    limit: PAGE_SIZE,
  }, {
    enabled: params?.enabled,
    refetchOnWindowFocus: 'always',
    initialCursor: 0,
    getNextPageParam: (lastPage) => {
      if (lastPage.data.length === 0) return undefined;
      const nextOffset = lastPage.meta.offset + lastPage.data.length;
      return nextOffset < lastPage.meta.total ? nextOffset : undefined;
    },
    refetchInterval: false,
  }));

  const videos = useMemo(
    () => videosQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [videosQuery.data],
  );

  const totalCount = videosQuery.data?.pages[0]?.meta.total ?? 0;

  const sentinelRef = useInfiniteScroll(videosQuery, params?.enabled !== false);

  return {
    videos,
    isLoading: videosQuery.isLoading,
    error: videosQuery.error instanceof Error ? videosQuery.error.message : null,
    hasNextPage: videosQuery.hasNextPage,
    fetchNextPage: () => videosQuery.fetchNextPage({ cancelRefetch: false }),
    isFetchingNextPage: videosQuery.isFetchingNextPage,
    isFetching: videosQuery.isFetching,
    isFetchNextPageError: videosQuery.isFetchNextPageError,
    refetch: videosQuery.refetch,
    totalCount,
    sentinelRef,
  };
}

/**
 * Hook to fetch a single video
 */
interface UseVideoReturn {
  video: Video | null;
  isLoading: boolean;
  error: string | null;
  /** Set when the account profile could not be read; the video was not looked up. */
  retryAuth: (() => void) | null;
}

export function useVideo(videoId: number | null): UseVideoReturn {
  const auth = useAuth();
  const { t } = useTranslation();

  const videoQuery = useQuery(trpc.videos.get.queryOptions({ id: videoId! }, {
    enabled: !!videoId && auth.status === 'authenticated',
    refetchOnWindowFocus: 'always',
    refetchInterval: query => {
      const video = query.state.data;
      return video?.source_type === 'youtube' && (IN_PROGRESS_STATUSES.includes(video.status) || video.youtube_recovery?.automatic_retry_pending === true) ? 5000 : false;
    },
  }));

  if (auth.status === 'unavailable') {
    return { video: null, isLoading: false, error: t('auth.unavailable.message'), retryAuth: auth.retry };
  }
  return {
    video: videoQuery.data || null,
    isLoading: (!!videoId && auth.status === 'loading') || videoQuery.isLoading,
    error: videoQuery.error instanceof Error ? videoQuery.error.message : null,
    retryAuth: null,
  };
}

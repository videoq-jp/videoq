import { useEffect, useLayoutEffect, useRef, useState, type RefCallback } from 'react';

interface InfiniteScrollQuery {
  hasNextPage: boolean;
  isFetching: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: (options: { cancelRefetch: boolean }) => Promise<unknown>;
}

export function useInfiniteScroll({
  hasNextPage,
  isFetching,
  isFetchNextPageError,
  fetchNextPage,
}: InfiniteScrollQuery, enabled = true): RefCallback<HTMLElement> {
  const [sentinelNode, setSentinelNode] = useState<HTMLElement | null>(null);

  const admitted = useRef(enabled);
  useLayoutEffect(() => { admitted.current = enabled; }, [enabled]);
  useEffect(() => {
    if (!sentinelNode || !enabled) return;
    let active = true;
    const observer = new IntersectionObserver((entries) => {
      if (active && admitted.current && entries[0]?.isIntersecting && hasNextPage && !isFetching && !isFetchNextPageError) {
        void fetchNextPage({ cancelRefetch: false });
      }
    });
    observer.observe(sentinelNode);
    return () => { active = false; observer.disconnect(); };
  }, [enabled, sentinelNode, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);

  return setSentinelNode;
}

'use client';
import { useCallback, useLayoutEffect, useState, type ReactNode, cloneElement, type ReactElement, type ComponentProps } from 'react';
import { useFetcher, useNavigation } from 'react-router';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import type { loader } from './video-library-page-route';

/** Appends server-rendered rows through Flight, keeping card rendering out of client JS. */
export function LibraryResults({ children, action, filter, subject, snapshot, firstPage, hasNext, loadingLabel, failureLabel, retryLabel }: {
  children: ReactElement<ComponentProps<'ul'>>; action: string; filter: string; subject: string; snapshot: string; firstPage: number; hasNext: boolean;
  loadingLabel: string; failureLabel: string; retryLabel: string;
}) {
  const fetcher = useFetcher<typeof loader>();
  const navigation = useNavigation();
  const response = fetcher.data?.append;
  const [state, setState] = useState<{ response: typeof response; pages: { page: number; items: ReactNode; hasNext: boolean }[]; failed: boolean }>({ response: undefined, pages: [], failed: false });
  const { pages, failed } = state;
  if (response !== state.response) {
    const valid = response?.base === snapshot;
    const accepted = valid && response.ok && response.subject === subject && response.filter === filter;
    setState({ response, failed: valid && (!response.ok || response.subject !== subject),
      pages: accepted && response.page === (pages.at(-1)?.page ?? firstPage) + 1
        ? [...pages, { page: response.page, items: response.items, hasNext: response.hasNext }] : pages });
  }
  const current = pages.at(-1);
  const nextPage = (current?.page ?? firstPage) + 1;
  const more = current?.hasNext ?? hasNext;
  const fetchNextPage = useCallback(async () => {
    setState(previous => ({ ...previous, failed: false }));
    const params = new URLSearchParams(filter);
    params.set('page', String(nextPage)); params.set('_append', snapshot);
    await fetcher.load(`${action}?${params}`);
  }, [action, filter, nextPage, snapshot, fetcher]);
  const changedOwner = response?.base === snapshot && response.ok && response.subject !== subject;
  useLayoutEffect(() => { if (changedOwner) notifySession(SESSION_CHECK_EVENT); }, [changedOwner]);
  const busy = fetcher.state !== 'idle';
  const sentinel = useInfiniteScroll({ hasNextPage: more, isFetching: busy || navigation.state !== 'idle', isFetchNextPageError: failed, fetchNextPage });
  return <>
    {cloneElement(children, { children: <>{children.props.children}{pages.map(page => <Rows key={page.page}>{page.items}</Rows>)}</> })}
    <div ref={sentinel} data-testid="infinite-scroll-sentinel" />
    {busy && <div className="flex justify-center mt-4"><span role="status" className="text-std-17N-170 text-solid-gray-600">{loadingLabel}</span></div>}
    {failed && <div role="alert"><p>{failureLabel}</p><button type="button" onClick={() => { void fetchNextPage(); }}>{retryLabel}</button></div>}
  </>;
}
function Rows({ children }: { children: ReactNode }) { return <>{children}</>; }

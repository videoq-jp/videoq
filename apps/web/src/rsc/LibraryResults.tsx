'use client';
import { cloneElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { useFetcher, useNavigation } from 'react-router';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import type { loader } from './video-library-page-route';

type PageResponse = Awaited<ReturnType<typeof loader>>['append'];
type PageMeta = { busy: boolean; more: boolean; failed: boolean };
type View = { identity: string; count: number; base: string; pages: Record<number, PageMeta> };

/** Owner/filter-scoped pages survive revalidation and refresh through isolated Flight requests.
 * React Router revalidates active fetcher loads with the root. Keep their view
 * token stable so that refresh does not start a second, duplicate query round.
 */
export function LibraryResults({ children, action, filter, subject, snapshot, firstPage, hasNext, loadingLabel, failureLabel, retryLabel }: {
  children: ReactElement<ComponentProps<'ul'>>; action: string; filter: string; subject: string; snapshot: string; firstPage: number; hasNext: boolean;
  loadingLabel: string; failureLabel: string; retryLabel: string;
}) {
  const prefix = useId() + ':library:';
  const identity = JSON.stringify([subject, action, filter, firstPage]);
  const [view, setView] = useState<View>({ identity, count: 0, base: snapshot, pages: {} });
  const base = view.identity === identity ? view.base : snapshot;
  const count = view.identity === identity && hasNext ? view.count : 0;
  if (view.identity !== identity || view.count !== count) setView({ identity, count, base, pages: view.identity === identity ? view.pages : {} });
  const navigation = useNavigation();
  const pages = Array.from({ length: count }, (_, index) => ({ page: firstPage + index + 1, meta: view.pages[firstPage + index + 1] }));
  const end = pages.filter(item => item.meta && !item.meta.busy && !item.meta.failed && !item.meta.more).reduce((last, item) => Math.min(last, item.page - firstPage), count);
  if (end < count) setView(current => ({ ...current, count: end }));
  const failed = pages.some(item => item.meta?.failed);
  const busy = pages.some(item => !item.meta || item.meta.busy);
  const more = count === 0 ? hasNext : view.pages[firstPage + count]?.more ?? false;
  const onStatus = useCallback((page: number, meta: PageMeta) => {
    setView(current => {
      if (current.identity !== identity || current.base !== base) return current;
      const previous = current.pages[page];
      if (previous?.busy === meta.busy && previous.more === meta.more && previous.failed === meta.failed) return current;
      return { ...current, pages: { ...current.pages, [page]: meta } };
    });
  }, [identity, base]);
  const canAppend = useRef(false);
  useLayoutEffect(() => { canAppend.current = more && !busy && !failed && navigation.state === 'idle'; }, [more, busy, failed, navigation.state]);
  const fetchNextPage = useCallback(() => {
    if (canAppend.current) {
      canAppend.current = false;
      setView(current => current.identity === identity ? { ...current, count: current.count + 1 } : current);
    }
    return Promise.resolve();
  }, [identity]);
  const sentinel = useInfiniteScroll({ hasNextPage: more, isFetching: busy || navigation.state !== 'idle', isFetchNextPageError: failed, fetchNextPage });
  return <>
    {cloneElement(children, { children: <>{children.props.children}{Array.from({ length: Math.min(count, end) }, (_, index) => {
      const page = firstPage + index + 1;
      return <LibraryPage key={`${identity}:${page}`} fetcherKey={prefix + page} action={action} filter={filter} subject={subject} snapshot={base} page={page} onStatus={onStatus} failureLabel={failureLabel} retryLabel={retryLabel} />;
    })}</> })}
    <div ref={sentinel} data-testid="infinite-scroll-sentinel" />
    {busy && <div className="flex justify-center mt-4"><span role="status" className="text-std-17N-170 text-solid-gray-600">{loadingLabel}</span></div>}
  </>;
}

function LibraryPage({ fetcherKey, action, filter, subject, snapshot, page, failureLabel, retryLabel, onStatus }: {
  fetcherKey: string; action: string; filter: string; subject: string; snapshot: string; page: number; failureLabel: string; retryLabel: string; onStatus: (page: number, meta: PageMeta) => void;
}) {
  const { load, data, state } = useFetcher<typeof loader>({ key: fetcherKey });
  const response = data?.append;
  const identity = JSON.stringify([subject, action, filter, page]);
  const [cached, setCached] = useState<{ identity: string; response?: PageResponse; items?: ReactNode }>({ identity });
  const belongs = response?.base === snapshot;
  const accepted = belongs && response.ok && response.subject === subject && response.filter === filter && response.page === page;
  const items = accepted ? response.items : cached.identity === identity ? cached.items : undefined;
  if (cached.identity !== identity || cached.response !== response) setCached({ identity, response, items });
  const request = useCallback(async () => {
    const params = new URLSearchParams(filter);
    params.set('page', String(page)); params.set('_append', snapshot);
    await load(`${action}?${params}`);
  }, [action, filter, page, snapshot, load]);
  useEffect(() => { void request(); }, [request]);
  const changedOwner = belongs && response.ok && response.subject !== subject;
  useLayoutEffect(() => { if (changedOwner) notifySession(SESSION_CHECK_EVENT); }, [changedOwner]);
  const failed = belongs && !accepted;
  const busy = state !== 'idle' || !belongs;
  const more = accepted && response.hasNext;
  useLayoutEffect(() => { onStatus(page, { busy, more, failed }); }, [onStatus, page, busy, more, failed]);
  return <>{items}{failed && <li role="alert"><p>{failureLabel}</p><button type="button" disabled={state !== 'idle'} onClick={() => { void request(); }}>{retryLabel}</button></li>}</>;
}

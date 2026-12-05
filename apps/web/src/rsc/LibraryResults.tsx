'use client';
import { cloneElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { useFetcher, useNavigation } from 'react-router';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { BrowseLoadingStatus } from '../components/video/BrowseProgress';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import { useLibraryHistory, type SavedPage } from './LibraryHistory';
import type { loader } from './video-library-page-route';

type PageResponse = Awaited<ReturnType<typeof loader>>['append'];
type PageMeta = { busy: boolean; more: boolean; failed: boolean };
const through = <T,>(rows: Record<number, T>, last: number): Record<number, T> => Object.fromEntries(Object.entries(rows).filter(([page]) => Number(page) <= last));
type View = { identity: string; count: number; base: string; pages: Record<number, PageMeta>; rows: Record<number, ReactNode> };

/** Owner/filter-scoped pages survive revalidation and refresh through isolated Flight requests.
 * React Router revalidates active fetcher loads with the root. Keep their view
 * token stable so that refresh does not start a second, duplicate query round.
 */
export function LibraryResults({ children, action, filter, subject, snapshot, firstPage, hasNext, loadingLabel, failureLabel, retryLabel }: {
  children: ReactElement<ComponentProps<'ul'>>; action: string; filter: string; subject: string; snapshot: string; firstPage: number; hasNext: boolean;
  loadingLabel: string; failureLabel: string; retryLabel: string;
}) {
  const identity = JSON.stringify([subject, action, filter, firstPage]);
  const history = useLibraryHistory(subject);
  const restore = (): View => { const saved = history?.read(identity); return { identity, count: saved?.count ?? 0, base: snapshot, pages: {}, rows: saved?.rows ?? {} }; };
  const [view, setView] = useState<View>(restore);
  const base = view.identity === identity ? view.base : snapshot;
  const count = view.identity === identity && hasNext ? view.count : 0;
  if (view.identity !== identity) setView(restore());
  else if (view.count !== count) setView({ ...view, count, pages: {}, rows: {} });
  const navigation = useNavigation();
  const pages = Array.from({ length: count }, (_, index) => ({ page: firstPage + index + 1, meta: view.pages[firstPage + index + 1] }));
  const end = pages.filter(item => item.meta && !item.meta.busy && !item.meta.failed && !item.meta.more).reduce((last, item) => Math.min(last, item.page - firstPage), count);
  if (end < count) setView(current => ({ ...current, count: end, pages: through(current.pages, firstPage + end), rows: through(current.rows, firstPage + end) }));
  const failed = pages.some(item => item.meta?.failed);
  const busy = pages.some(item => !item.meta || item.meta.busy);
  const more = count === 0 ? hasNext : view.pages[firstPage + count]?.more ?? false;
  const onStatus = useCallback((page: number, meta: PageMeta, response?: SavedPage) => {
    setView(current => {
      if (current.identity !== identity || current.base !== base) return current;
      const previous = current.pages[page];
      if (previous?.busy === meta.busy && previous.more === meta.more && previous.failed === meta.failed && (!response || current.rows[page] === response.items)) return current;
      return { ...current, pages: { ...current.pages, [page]: meta }, rows: response ? { ...current.rows, [page]: response.items } : current.rows };
    });
  }, [identity, base]);
  useEffect(() => {
    const save = () => {
      if (view.identity !== identity) return;
      let count = 0;
      const rows: Record<number, ReactNode> = {};
      while (count < view.count && (firstPage + count + 1 in view.rows)) { count++; rows[firstPage + count] = view.rows[firstPage + count]; }
      history?.save(identity, { count, rows });
    };
    save(); return save;
  }, [history, identity, view, firstPage]);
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
      return <LibraryPage key={`${identity}:${page}`} action={action} filter={filter} subject={subject} snapshot={base} page={page} onStatus={onStatus} initial={view.rows[page]} failureLabel={failureLabel} retryLabel={retryLabel} />;
    })}</> })}
    <div ref={sentinel} data-testid="infinite-scroll-sentinel" />
    {busy && <div className="flex justify-center mt-4"><BrowseLoadingStatus label={loadingLabel} /></div>}
  </>;
}

function LibraryPage({ action, filter, subject, snapshot, page, failureLabel, retryLabel, onStatus, initial }: {
  action: string; filter: string; subject: string; snapshot: string; page: number; failureLabel: string; retryLabel: string; initial?: ReactNode; onStatus: (page: number, meta: PageMeta, response?: SavedPage) => void;
}) {
  const { load, data, state } = useFetcher<typeof loader>();
  const response = data?.append;
  const identity = JSON.stringify([subject, action, filter, page]);
  const [cached, setCached] = useState<{ identity: string; response?: PageResponse; items?: ReactNode }>({ identity, items: initial });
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
  useLayoutEffect(() => { onStatus(page, { busy, more, failed }, accepted ? response : undefined); }, [onStatus, page, busy, more, failed, accepted, response]);
  return <>{items}{failed && <li role="alert"><p>{failureLabel}</p><button type="button" disabled={state !== 'idle'} onClick={() => { void request(); }}>{retryLabel}</button></li>}</>;
}

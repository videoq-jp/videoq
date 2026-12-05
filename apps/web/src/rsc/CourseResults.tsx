'use client';
import { cloneElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { useCourseHistory, type SavedCourseRows } from './LibraryHistory';
import { preparedElement } from './prepared-element';
import { useFetcher, useNavigation, useRevalidator } from 'react-router';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { BrowseLoadingStatus } from '../components/video/BrowseProgress';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import { CourseOrdering } from './CourseOrdering';
import type { loader } from './course-page-route';
type Rows = SavedCourseRows;
type Page = { busy: boolean; failed: boolean; more: boolean; response?: Rows };
type View = { identity: string; base: string; snapshot: string; first: Rows; count: number; pages: Record<number, Page> };
const through = (pages: View['pages'], last: number) => Object.fromEntries(Object.entries(pages).filter(([page]) => Number(page) <= last));

export function CourseResults({ subject, snapshot, action, locale, first, hasNext, unavailable, list, joinedHeading, empty, failure, retry, loadingLabel, resultsLabel }: {
  subject: string; snapshot: string; action: string; locale: 'ja' | 'en'; first: Rows; hasNext: boolean; unavailable: boolean;
  list: ReactElement<ComponentProps<'ul'>>; joinedHeading: ReactNode; empty: ReactNode; failure: ReactNode; retry: ReactElement<ComponentProps<'button'>>; loadingLabel: string; resultsLabel: string;
}) {
  const identity = JSON.stringify([subject, action]);
  const history = useCourseHistory(subject);
  const initial = (): View => {
    const saved = history?.read(identity);
    const pages = Object.fromEntries(Object.entries(saved?.rows ?? {}).map(([page, response]) => [page, { busy: true, failed: false, more: false, response }]));
    return { identity, base: snapshot, snapshot, first, count: saved?.count ?? 0, pages };
  };
  const [view, setView] = useState<View>(initial);
  const same = view.identity === identity;
  const count = same && (hasNext || unavailable) ? view.count : 0;
  if (!same) setView(initial());
  else if (view.snapshot !== snapshot || view.count !== count) setView({ ...view, snapshot, first: unavailable ? view.first : first, count, pages: count ? view.pages : {} });
  const current = same ? view : initial();
  const navigation = useNavigation(), { revalidate, state: revalidation } = useRevalidator();
  const pages = Array.from({ length: count }, (_, index) => ({ page: index + 2, state: current.pages[index + 2] }));
  const end = pages.filter(({ state }) => state && !state.busy && !state.failed && !state.more).reduce((end, item) => Math.min(end, item.page - 1), count);
  if (end < count) setView(value => ({ ...value, count: end, pages: through(value.pages, end + 1) }));
  const failedPage = pages.find(({ state }) => state?.failed);
  const busy = pages.some(({ state }) => !state || state.busy);
  const more = count ? current.pages[count + 1]?.more ?? false : hasNext;
  const rows: Rows = { owned: [], joined: [] }, seen = new Set<number>();
  const sources = [unavailable ? current.first : first, ...pages.slice(0, end).map(({ state }) => state?.response).filter((value): value is Rows => !!value)];
  for (const source of sources) for (const kind of ['owned', 'joined'] as const) for (const row of source[kind]) {
    if (!seen.has(row.id)) { seen.add(row.id); rows[kind].push(row); }
  }
  const report = useCallback((page: number, value: Page) => {
    setView(current => {
      if (current.identity !== identity) return current;
      const previous = current.pages[page];
      if (previous?.busy === value.busy && previous.failed === value.failed && previous.more === value.more && previous.response === value.response) return current;
      return { ...current, pages: { ...current.pages, [page]: value } };
    });
  }, [identity]);
  useEffect(() => {
    const save = () => {
      if (view.identity !== identity) return;
      let count = 0;
      const rows: Record<number, Rows> = {};
      while (count < view.count && view.pages[count + 2]?.response) {
        count++;
        const { owned, joined } = view.pages[count + 1].response!;
        rows[count + 1] = { owned, joined };
      }
      history?.save(identity, { count, rows });
    };
    save(); return save;
  }, [history, identity, view]);
  const retries = useRef(new Map<number, () => void>());
  const register = useCallback((page: number, retry: (() => void) | null) => { if (retry) retries.current.set(page, retry); else retries.current.delete(page); }, []);
  const allowed = useRef(false);
  useLayoutEffect(() => { allowed.current = more && !busy && !failedPage && !unavailable && navigation.state === 'idle' && revalidation === 'idle'; }, [more, busy, failedPage, unavailable, navigation.state, revalidation]);
  const next = useCallback(() => {
    if (allowed.current) { allowed.current = false; setView(value => ({ ...value, count: value.count + 1 })); }
    return Promise.resolve();
  }, []);
  const sentinel = useInfiniteScroll({ hasNextPage: more, isFetching: busy || navigation.state !== 'idle' || revalidation !== 'idle', isFetchNextPageError: !!failedPage || unavailable, fetchNextPage: next });
  const resultsFrame = useRef<HTMLDivElement>(null);
  const retryRegion = useRef<HTMLDivElement>(null);
  const retryOrigin = useRef<Element | null>(null);
  const retryPending = useRef(false);
  useLayoutEffect(() => {
    if (!retryOrigin.current) return;
    if (busy || revalidation !== 'idle') { retryPending.current = true; return; }
    if (!retryPending.current) return;
    if (document.activeElement === retryOrigin.current || document.activeElement === document.body) {
      if (unavailable || failedPage) retryRegion.current?.querySelector<HTMLButtonElement>('button')?.focus();
      else resultsFrame.current?.focus();
    }
    retryOrigin.current = null;
    retryPending.current = false;
  }, [unavailable, failedPage, busy, revalidation]);
  return <>
    {(unavailable || failedPage) && <div ref={retryRegion} className="mb-6">{failure}<RetryControl disabled={busy || revalidation !== 'idle'} onClick={() => {
      retryOrigin.current = retryRegion.current?.contains(document.activeElement) ? document.activeElement : null;
      retryPending.current = false;
      if (unavailable) void revalidate(); else if (failedPage) retries.current.get(failedPage.page)?.();
    }}>{retry}</RetryControl></div>}
    <div ref={resultsFrame} data-results-frame role="region" aria-label={resultsLabel} tabIndex={-1} className="app-focus min-h-96">
      {!rows.owned.length && !rows.joined.length ? !unavailable && empty : <>
        {rows.owned.length > 0 && <CourseOrdering key={identity} rows={rows.owned} locale={locale} list={list} failure={failure} retry={retry} />}
        {rows.joined.length > 0 && <section className={rows.owned.length ? 'mt-10' : ''}>{joinedHeading}{cloneElement(preparedElement<ComponentProps<'ul'>>(list), { children: rows.joined.map(row => cloneElement(preparedElement<ComponentProps<'li'>>(row.content), { key: row.id })) })}</section>}
      </>}
      <div ref={sentinel} data-testid="courses-infinite-scroll-sentinel" />
      {busy && <div className="flex justify-center mt-4"><BrowseLoadingStatus label={loadingLabel} /></div>}
    </div>
    {pages.slice(0, end).map(({ page }) => <CoursePage key={`${identity}:${page}`} action={action} base={current.base} subject={subject} page={page} report={report} register={register} initial={current.pages[page]?.response} />)}
  </>;
}
function CoursePage({ action, base, subject, page, report, register, initial }: {
  action: string; base: string; subject: string; page: number; initial?: Rows; report: (page: number, value: Page) => void; register: (page: number, retry: (() => void) | null) => void;
}) {
  const { load, data, state } = useFetcher<typeof loader>();
  const response = data?.append;
  const belongs = response?.base === base && response.page === page;
  const accepted = belongs && response.ok && response.subject === subject;
  const [saved, setSaved] = useState<Rows | undefined>(initial);
  if (accepted && saved !== response) setSaved(response);
  const request = useCallback(() => { void load(`${action}?page=${page}&_append=${encodeURIComponent(base)}`); }, [load, action, page, base]);
  useLayoutEffect(() => { request(); register(page, request); return () => register(page, null); }, [request, register, page]);
  useLayoutEffect(() => {
    if (belongs && response.ok && response.subject !== subject) notifySession(SESSION_CHECK_EVENT);
  }, [belongs, response, subject]);
  useLayoutEffect(() => { report(page, { busy: state !== 'idle' || !belongs, failed: belongs && !accepted, more: accepted && response.hasNext, response: accepted ? response : saved }); }, [report, page, state, belongs, accepted, response, saved]);
  return null;
}

function RetryControl({ children, disabled, onClick }: { children: ReactElement<ComponentProps<'button'>>; disabled: boolean; onClick: () => void }) {
  return cloneElement(preparedElement<ComponentProps<'button'>>(children), { disabled, 'aria-busy': disabled, onClick });
}

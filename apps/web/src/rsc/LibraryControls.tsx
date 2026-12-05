'use client';
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { NavigationType, useLocation, useNavigationType, useSearchParams } from 'react-router';
import type { LibraryParameters } from '../lib/video-library-parameters';

const ControlsContext = createContext<((updates: Record<string, string | null>) => void) | null>(null);
export function useLibraryUpdate() {
  const update = useContext(ControlsContext);
  if (!update) throw new Error('Missing library controls');
  return update;
}
/** Server-rendered fields retain the original presentation; this owns URL updates only. */
export function LibraryControls({ query, inputValue, children }: { query: LibraryParameters; inputValue: string; children: ReactNode }) {
  const [search, setSearch] = useSearchParams();
  const location = useLocation();
  const navigationType = useNavigationType();
  const composing = useRef(false);
  const ownSearch = useRef<string | null>(null);
  const latestSearch = useRef(search);
  const previousLocation = useRef(location.key);
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    latestSearch.current = search;
    if (previousLocation.current === location.key) return;
    previousLocation.current = location.key;
    // Our response must not replace a newer draft or touch an active IME range.
    const ownNavigation = navigationType !== NavigationType.Pop && ownSearch.current === search.toString();
    ownSearch.current = null;
    if (ownNavigation) return;
    clearTimeout(timer.current);
    const input = root.current?.querySelector<HTMLInputElement>('input[name=q]');
    if (input && !composing.current) input.value = search.get('q') ?? '';
  }, [location.key, navigationType, search]);
  const update = (updates: Record<string, string | null>) => {
    clearTimeout(timer.current);
    const next = new URLSearchParams(latestSearch.current);
    next.delete('page');
    const input = root.current?.querySelector<HTMLInputElement>('input[name=q]');
    for (const [key, value] of Object.entries({ q: composing.current ? latestSearch.current.get('q') : input?.value ?? inputValue, ...updates })) {
      if (value === null || value === '') next.delete(key); else next.set(key, value);
    }
    ownSearch.current = next.toString();
    setSearch(next, { replace: true, preventScrollReset: true });
  };
  const scheduleSearch = (input: HTMLInputElement) => {
    clearTimeout(timer.current);
    if (composing.current) return;
    const value = input.value;
    timer.current = setTimeout(() => {
      if (!composing.current) update({ q: value });
    }, 250);
  };
  return <ControlsContext value={update}><div ref={root} className="contents" onCompositionStart={event => {
    if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'search') return;
    composing.current = true;
    clearTimeout(timer.current);
  }} onCompositionEnd={event => {
    if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'search') return;
    composing.current = false;
    scheduleSearch(event.target);
  }} onChange={event => {
    if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'search') return;
    scheduleSearch(event.target);
  }} onClick={event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-library-status],button[data-library-tag]');
    if (!button) return;
    if (button.dataset.libraryStatus !== undefined) {
      const status = button.dataset.libraryStatus;
      update({ status: status === 'all' ? null : status });
    } else {
      const id = Number(button.dataset.libraryTag);
      const selected = query.tags.includes(id) ? query.tags.filter(value => value !== id) : [...query.tags, id].sort((a, b) => a - b);
      update({ tags: selected.length ? selected.join(',') : null });
    }
  }}>{children}</div></ControlsContext>;
}

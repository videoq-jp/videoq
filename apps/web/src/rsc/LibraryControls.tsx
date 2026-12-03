'use client';
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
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
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const submitted = useRef<string | null>(null);
  const draft = useRef<string | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    // In RSC, router context and streamed props can commit separately. Invalidate
    // local typing at the actual history event rather than its delayed action type.
    const restore = () => {
      clearTimeout(timer.current);
      submitted.current = null;
      draft.current = null;
      const input = root.current?.querySelector<HTMLInputElement>('input[name=q]');
      if (input) input.value = new URLSearchParams(window.location.search).get('q') ?? '';
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  useEffect(() => {
    // A response to the previous debounced value must not erase newer typing or
    // cancel its timer. History navigation still restores the URL's exact value.
    if (submitted.current === inputValue && draft.current !== null && draft.current !== inputValue) return;
    clearTimeout(timer.current);
    submitted.current = null;
    draft.current = null;
    const input = root.current?.querySelector<HTMLInputElement>('input[name=q]');
    if (input) input.value = inputValue;
  }, [inputValue]);
  const update = (updates: Record<string, string | null>) => {
    clearTimeout(timer.current);
    const next = new URLSearchParams(search);
    next.delete('page');
    const input = root.current?.querySelector<HTMLInputElement>('input[name=q]');
    submitted.current = updates.q ?? input?.value ?? inputValue;
    for (const [key, value] of Object.entries({ q: input?.value ?? inputValue, ...updates })) {
      if (value === null || value === '') next.delete(key); else next.set(key, value);
    }
    setSearch(next, { replace: true, preventScrollReset: true });
  };
  return <ControlsContext value={update}><div ref={root} className="contents" onChange={event => {
    if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'search') return;
    const value = event.target.value;
    draft.current = value;
    clearTimeout(timer.current); timer.current = setTimeout(() => update({ q: value }), 250);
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

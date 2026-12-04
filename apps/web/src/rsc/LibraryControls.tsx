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
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    clearTimeout(timer.current);
    const input = root.current?.querySelector<HTMLInputElement>('input[name=q]');
    if (input) input.value = inputValue;
  }, [inputValue]);
  const update = (updates: Record<string, string | null>, replace = false) => {
    clearTimeout(timer.current);
    const next = new URLSearchParams(search);
    next.delete('page');
    const input = root.current?.querySelector<HTMLInputElement>('input[name=q]');
    for (const [key, value] of Object.entries({ q: input?.value ?? inputValue, ...updates })) {
      if (value === null || value === '') next.delete(key); else next.set(key, value);
    }
    setSearch(next, { replace, preventScrollReset: true });
  };
  return <ControlsContext value={update}><div ref={root} className="contents" onChange={event => {
    if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'search') return;
    const value = event.target.value;
    clearTimeout(timer.current); timer.current = setTimeout(() => update({ q: value }, true), 250);
  }} onClick={event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-library-status],button[data-library-tag],button[data-library-clear]');
    if (!button) return;
    if (button.hasAttribute('data-library-clear')) { update({ q: null, status: null, tags: null }); return; }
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

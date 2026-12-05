'use client';
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useBrowseSearchReset } from '../components/browse/browse-search-context';
import { updateLibrarySearch } from '../lib/update-library-search';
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
  const browseSearch = useBrowseSearchReset();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const input = root.current?.querySelector<HTMLInputElement>('input[name=q]');
    if (input) input.value = inputValue;
  }, [inputValue]);
  const update = (updates: Record<string, string | null>, replace = false) => {
    const next = updateLibrarySearch(search, updates);
    setSearch(next, { replace, preventScrollReset: true });
  };
  return <ControlsContext value={update}><div ref={root} className="contents" onSubmit={event => {
    if (!(event.target instanceof HTMLFormElement) || !event.target.hasAttribute('data-library-search')) return;
    event.preventDefault();
    const value = new FormData(event.target).get('q');
    update({ q: typeof value === 'string' ? value : '' });
  }} onClick={event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-library-status],button[data-library-tag],button[data-library-clear]');
    if (!button) return;
    if (button.hasAttribute('data-library-clear')) {
      browseSearch?.();
      const input = root.current?.querySelector<HTMLInputElement>('input[name=q]'); if (input) input.value = '';
      update({ q: null, status: null, tags: null }); return;
    }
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

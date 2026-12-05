'use client';
import { useContext, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { updateLibrarySearch } from '../../lib/update-library-search';

import { SearchContext, ResetContext } from './browse-search-context';

/** Per-shell state: responsive forms share an unsent draft, never data between accounts. */
export function BrowseSearchProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const committed = params.get('q') ?? '';
  const [state, setState] = useState({ path: location.pathname, committed, draft: committed });
  if (state.path !== location.pathname || state.committed !== committed) {
    setState({ path: location.pathname, committed, draft: committed });
  }
  const setDraft = useCallback((draft: string) => setState(current => ({ ...current, draft })), []);
  const clear = useCallback(() => setDraft(''), [setDraft]);
  return <ResetContext value={clear}><SearchContext value={{ draft: state.draft, setDraft, clear,
    submit: value => setParams(updateLibrarySearch(params, { q: value }), { preventScrollReset: true }),
  }}>{children}</SearchContext></ResetContext>;
}

/** Enhances server-prepared forms without importing their UI factories into the client. */
export function BrowseSearchControl({ children, placement }: { children: ReactNode; placement: 'header' | 'main' }) {
  const search = useContext(SearchContext);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!search) return;
    const input = root.current?.querySelector<HTMLInputElement>('input[name=q]');
    if (input && input.value !== search.draft) input.value = search.draft;
  }, [search]);
  return <div ref={root} className={placement === 'header' ? 'library-header-search min-w-0' : 'library-main-search min-w-[min(100%,24rem)] flex-1'}
    onInputCapture={event => {
      if (search && event.target instanceof HTMLInputElement && event.target.name === 'q') search.setDraft(event.target.value);
    }} onSubmitCapture={event => {
      if (!search || !(event.target instanceof HTMLFormElement) || !event.target.hasAttribute('data-library-search')) return;
      event.preventDefault(); event.stopPropagation();
      const value = new FormData(event.target).get('q'); search.submit(typeof value === 'string' ? value : '');
    }}>{children}</div>;
}

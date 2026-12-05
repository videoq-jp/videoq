import { createContext, useContext } from 'react';

type SearchState = { draft: string; setDraft: (value: string) => void; submit: (value: string) => void; clear: () => void };
export const SearchContext = createContext<SearchState | null>(null);
export const ResetContext = createContext<(() => void) | null>(null);
export const useBrowseSearchReset = () => useContext(ResetContext);

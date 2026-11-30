import { parseResourceId } from '@videoq/trpc/resource-id';

export const LIBRARY_PAGE_SIZE = 24;
export const LIBRARY_STATUSES = ['all', 'completed', 'processing', 'error'] as const;
export const LIBRARY_ORDERINGS = ['uploaded_at_desc', 'uploaded_at_asc', 'title_asc'] as const;
export type LibraryStatus = typeof LIBRARY_STATUSES[number];
export type LibraryOrdering = typeof LIBRARY_ORDERINGS[number];
export interface LibraryParameters {
  q: string; status: LibraryStatus; ordering: LibraryOrdering; tags: number[]; page: number; upload: boolean;
}

export function libraryParameters(search: URLSearchParams): LibraryParameters {
  const requestedPage = parseResourceId(search.get('page') ?? undefined) ?? 1;
  return {
    q: (search.get('q') ?? '').trim(),
    status: LIBRARY_STATUSES.find(value => value === search.get('status')) ?? 'all',
    ordering: LIBRARY_ORDERINGS.find(value => value === search.get('ordering')) ?? 'uploaded_at_desc',
    tags: [...new Set(search.getAll('tags').flatMap(value => value.split(',')).map(value => parseResourceId(value)).filter((value): value is number => value !== null))].sort((a, b) => a - b),
    page: Number.isSafeInteger((requestedPage - 1) * LIBRARY_PAGE_SIZE) ? requestedPage : 1,
    upload: search.get('upload') === 'true',
  };
}

/** Rebuild only public UI parameters; never expose the framework's _routes input. */
export function librarySearch(query: LibraryParameters, changes: Partial<LibraryParameters> = {}) {
  const next = { ...query, ...changes };
  const search = new URLSearchParams();
  if (next.q) search.set('q', next.q);
  if (next.status !== 'all') search.set('status', next.status);
  if (next.ordering !== 'uploaded_at_desc') search.set('ordering', next.ordering);
  if (next.tags.length) search.set('tags', next.tags.join(','));
  if (next.page > 1) search.set('page', String(next.page));
  if (next.upload) search.set('upload', 'true');
  return search.size ? `?${search}` : '';
}

export function libraryApiInput(query: LibraryParameters) {
  return { q: query.q || undefined, tags: query.tags.length ? query.tags : undefined,
    status: query.status === 'all' ? undefined : query.status === 'processing' ? 'pending,processing,indexing,uploading' : query.status,
    ordering: query.ordering, limit: LIBRARY_PAGE_SIZE, cursor: (query.page - 1) * LIBRARY_PAGE_SIZE };
}

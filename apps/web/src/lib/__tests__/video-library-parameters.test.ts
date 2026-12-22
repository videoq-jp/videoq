import { describe, expect, it } from 'vitest';
import { libraryApiInput, libraryParameters, librarySearch } from '@/lib/video-library-parameters';

describe('video library URL state', () => {
  it('round-trips filters, pagination and direct upload without framework parameters', () => {
    const query = libraryParameters(new URLSearchParams('q= 日本語 &status=processing&ordering=title_asc&tags=3,1,3&tags=2&page=3&upload=true&_routes=root'));
    const search = librarySearch(query);
    expect(search).not.toContain('_routes');
    expect(libraryParameters(new URLSearchParams(search))).toEqual(query);
    expect(libraryApiInput(query)).toEqual({ q: '日本語', tags: [1, 2, 3], status: 'pending,processing,indexing,uploading', ordering: 'title_asc', limit: 24, cursor: 48 });
    const reset = librarySearch(query, { q: '', status: 'all', tags: [], page: 1, upload: false });
    expect(reset).toBe('?ordering=title_asc');
  });

  it('normalizes invalid IDs, unsafe offsets and unsupported filters', () => {
    const query = libraryParameters(new URLSearchParams('tags=1e2,-1,0,2,9007199254740992&status=unknown&ordering=random&page=9007199254740991'));
    expect(query).toMatchObject({ tags: [2], status: 'all', ordering: 'uploaded_at_desc', page: 1 });
    expect(librarySearch(libraryParameters(new URLSearchParams()))).toBe('');
  });
});

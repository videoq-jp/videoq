import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useSearchParams } from 'react-router';
import { LibraryControls } from './LibraryControls';
import { VideoLibraryToolbar } from '../components/video/VideoLibraryToolbar';
import { libraryParameters } from '../lib/video-library-parameters';
import { LIBRARY_TOOLBAR_LABELS, type LibraryToolbarLabels } from '../lib/video-library-labels';
vi.unmock('react-router');
const labels = Object.fromEntries(LIBRARY_TOOLBAR_LABELS.map(key => [key, key])) as LibraryToolbarLabels;
function Controls() {
  const [params] = useSearchParams();
  const query = libraryParameters(params);
  return <LibraryControls query={query} inputValue={params.get('q') ?? ''}><VideoLibraryToolbar labels={labels} searchQuery={params.get('q') ?? ''} statusFilter={query.status} selectedTagIds={query.tags} tags={[{ id: 2, name: 'Science', color: 'blue' }]} sortControl={<button role="combobox">Sort</button>} tagManagement={<button>Manage tags</button>} /></LibraryControls>;

}
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe('existing library toolbar with Server data', () => {
  it('keeps typed search when a status or tag is changed, removes pagination and preserves other query state', async () => {
    vi.useFakeTimers();
    const router = createMemoryRouter([{ path: '/videos', element: <Controls /> }], { initialEntries: ['/videos?page=3&ordering=title_asc'] });
    render(<RouterProvider router={router} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'lecture' } });
    expect(router.state.location.search).toContain('page=3');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'filter.completed' })); });
    expect(new URLSearchParams(router.state.location.search)).toEqual(new URLSearchParams('ordering=title_asc&q=lecture&status=completed'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Science' })); });
    expect(screen.getByRole('button', { name: 'Science' })).toHaveAttribute('aria-pressed', 'true');
    expect(router.state.location.search).toContain('tags=2');
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    expect(router.state.location.search).toContain('tags=2');
  });
});

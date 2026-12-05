import { LibraryClearLink } from './LibraryClearLink';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useSearchParams } from 'react-router';
import { LibraryControls } from './LibraryControls';
import { LibrarySort } from './LibrarySort';
import { VideoLibrarySortView } from '../components/video/VideoLibrarySortView';
import { VideoLibraryToolbar } from '../components/video/VideoLibraryToolbar';
import { libraryParameters } from '../lib/video-library-parameters';
import { LIBRARY_TOOLBAR_LABELS, type LibraryToolbarLabels } from '../lib/video-library-labels';
vi.unmock('react-router');
const labels = Object.fromEntries(LIBRARY_TOOLBAR_LABELS.map(key => [key, key])) as LibraryToolbarLabels;
function Controls() {
  const [params] = useSearchParams();
  const query = libraryParameters(params);
  return <><LibraryClearLink to="/videos">Clear results</LibraryClearLink><LibraryControls query={query} inputValue={params.get('q') ?? ''}><VideoLibraryToolbar labels={labels} searchQuery={params.get('q') ?? ''} statusFilter={query.status} selectedTagIds={query.tags} tags={[{ id: 2, name: 'Science', color: 'blue' }]} sortControl={<LibrarySort value={query.ordering}><VideoLibrarySortView labels={{ uploadedDesc: "Newest", uploadedAsc: "Oldest", titleAsc: "Title" }} defaultValue={query.ordering} /></LibrarySort>} tagManagement={<button>Manage tags</button>} /></LibraryControls></>;

}
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe('existing library toolbar with Server data', () => {
  it('uses a native sort, preserves other URL conditions, and restores its DOM and value through history', async () => {
    const router = createMemoryRouter([{ path: '/videos', element: <Controls /> }], { initialEntries: ['/videos?q=lecture&tags=2&status=completed&page=3&source=link'] });
    render(<RouterProvider router={router} />);
    const panel = screen.getByText('details').closest('details')!;
    expect(panel).not.toHaveAttribute('open');
    fireEvent.click(screen.getByText('details'));
    expect(panel).toHaveAttribute('open');
    const select = screen.getByRole('combobox', { name: 'sortLabel' });
    expect(select.tagName).toBe('SELECT');
    expect(select).toHaveValue('uploaded_at_desc');
    const search = screen.getByRole('searchbox', { name: 'searchPlaceholder' });
    fireEvent.change(search, { target: { value: 'unsent' } });
    await act(async () => { fireEvent.change(select, { target: { value: 'title_asc' } }); });
    expect(new URLSearchParams(router.state.location.search)).toEqual(new URLSearchParams('q=lecture&tags=2&status=completed&source=link&ordering=title_asc'));
    expect(search).toHaveValue('unsent');
    await act(async () => { await router.navigate(-1); });
    expect(screen.getByRole('combobox')).toBe(select);
    expect(select).toHaveValue('uploaded_at_desc');
    await act(async () => { await router.navigate(1); });
    expect(select).toHaveValue('title_asc');
    await act(async () => { fireEvent.change(select, { target: { value: 'uploaded_at_desc' } }); });
    expect(router.state.location.search).not.toContain('ordering=');
  });

  it('keeps a draft while filters change and applies it only when the search is submitted', async () => {
    vi.useFakeTimers();
    const router = createMemoryRouter([{ path: '/videos', element: <Controls /> }], { initialEntries: ['/videos?page=3&ordering=title_asc'] });
    render(<RouterProvider router={router} />);
    fireEvent.click(screen.getByText('details'));
    fireEvent.change(screen.getByRole('searchbox', { name: 'searchPlaceholder' }), { target: { value: 'lecture' } });
    expect(router.state.location.search).toContain('page=3');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'filter.completed' })); });
    expect(new URLSearchParams(router.state.location.search)).toEqual(new URLSearchParams('ordering=title_asc&status=completed'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Science' })); });
    expect(screen.getByRole('button', { name: 'Science' })).toHaveAttribute('aria-pressed', 'true');
    expect(router.state.location.search).toContain('tags=2');
    expect(screen.getByRole('searchbox', { name: 'searchPlaceholder' })).toHaveValue('lecture');
    await act(async () => { fireEvent.submit(screen.getByRole('search')); });
    expect(router.state.location.search).toContain('q=lecture');
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    expect(router.state.location.search).toContain('tags=2');
  });
  it('restores selected conditions through browser history and keeps ordering when clearing', async () => {
    const router = createMemoryRouter([{ path: '/videos', element: <Controls /> }], { initialEntries: ['/videos?ordering=title_asc'] });
    render(<RouterProvider router={router} />);
    fireEvent.click(screen.getByText('details'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'filter.completed' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Science' })); });
    expect(router.state.location.search).toContain('tags=2');
    await act(async () => { await router.navigate(-1); });
    expect(router.state.location.search).toContain('status=completed');
    expect(router.state.location.search).not.toContain('tags=');
    expect(screen.getByRole('button', { name: 'Science' })).toHaveAttribute('aria-pressed', 'false');
    await act(async () => { await router.navigate(1); });
    expect(screen.getByRole('button', { name: 'Science' })).toHaveAttribute('aria-pressed', 'true');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'clearFilters' })); });
    expect(router.state.location.search).toBe('?ordering=title_asc');
  });

  it('searches tag choices without changing the video query or selected conditions', async () => {
    vi.useFakeTimers();
    const router = createMemoryRouter([{ path: '/videos', element: <Controls /> }], { initialEntries: ['/videos?q=lecture&tags=2&page=3'] });
    render(<RouterProvider router={router} />);
    fireEvent.click(screen.getByText('details'));
    const tagSearch = screen.getByRole('searchbox', { name: 'tagSearch' });
    fireEvent.change(tagSearch, { target: { value: 'absent' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(router.state.location.search).toBe('?q=lecture&tags=2&page=3');
    expect(screen.queryByRole('button', { name: 'Science' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('noMatchingTags');
    fireEvent.change(tagSearch, { target: { value: 'ＳＣＩ' } });
    expect(screen.getByRole('button', { name: 'Science' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Science' })); });
    expect(new URLSearchParams(router.state.location.search)).toEqual(new URLSearchParams('q=lecture'));
  });

  it('restores submitted queries through history, and clears an unsent draft with all conditions', async () => {
    const router = createMemoryRouter([{ path: '/videos', element: <Controls /> }], { initialEntries: ['/videos?q=old&status=completed&tags=2&page=3&ordering=title_asc&source=link'] });
    render(<RouterProvider router={router} />);
    const input = screen.getByRole('searchbox', { name: 'searchPlaceholder' }); input.focus();
    fireEvent.change(input, { target: { value: 'new' } });
    expect(router.state.location.search).toContain('q=old');
    await act(async () => { fireEvent.submit(screen.getByRole('search')); });
    expect(new URLSearchParams(router.state.location.search)).toEqual(new URLSearchParams('q=new&status=completed&tags=2&ordering=title_asc&source=link'));
    expect(input).toHaveFocus();
    await act(async () => { await router.navigate(-1); });
    expect(input).toHaveValue('old');
    expect(router.state.location.search).toContain('page=3');
    fireEvent.change(input, { target: { value: 'unsent' } });
    fireEvent.click(screen.getByText('details'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'clearFilters' })); });
    expect(input).toHaveValue('');
    expect(new URLSearchParams(router.state.location.search)).toEqual(new URLSearchParams('ordering=title_asc&source=link'));
  });

  it('clears an unsent draft from the results-frame action even when the applied query is empty', async () => {
    const router = createMemoryRouter([{ path: '/videos', element: <Controls /> }], { initialEntries: ['/videos?status=error'] });
    render(<RouterProvider router={router} />);
    const input = screen.getByRole('searchbox', { name: 'searchPlaceholder' });
    fireEvent.change(input, { target: { value: 'unsent' } });
    await act(async () => { fireEvent.click(screen.getByRole('link', { name: 'Clear results' })); });
    expect(router.state.location.search).toBe('');
    expect(input).toHaveValue('');
  });

});

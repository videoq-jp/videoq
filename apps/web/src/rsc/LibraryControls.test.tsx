import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLoaderData, useSearchParams } from 'react-router';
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
  it('discards a draft on a real history event even when the URL search value is unchanged', async () => {
    vi.useFakeTimers();
    const router = createMemoryRouter([{ path: '/videos', element: <Controls /> }], { initialEntries: ['/videos?q=old'] });
    render(<RouterProvider router={router} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'unsent' } });
    const previous = window.location.href;
    window.history.replaceState(null, '', '/videos?q=old');
    try {
      fireEvent.popState(window);
      expect(screen.getByRole('searchbox')).toHaveValue('old');
      await act(async () => { await vi.advanceTimersByTimeAsync(250); });
      expect(new URLSearchParams(router.state.location.search).get('q')).toBe('old');
    } finally { window.history.replaceState(null, '', previous); }
  });

  it('does not treat a router action change before streamed props as an input acknowledgement', async () => {
    vi.useFakeTimers();
    let publish!: (value: string) => void;
    function StreamedControls() {
      const [inputValue, setInputValue] = useState('');
      useEffect(() => { publish = setInputValue; }, []);
      const [params] = useSearchParams();
      return <LibraryControls query={libraryParameters(params)} inputValue={inputValue}><input name="q" type="search" defaultValue={inputValue} /></LibraryControls>;
    }
    const router = createMemoryRouter([{ path: '/videos', element: <StreamedControls /> }], { initialEntries: ['/videos'] });
    render(<RouterProvider router={router} />);
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'lec' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    fireEvent.change(search, { target: { value: 'lecture' } });
    await act(async () => { publish('lec'); });
    expect(search).toHaveValue('lecture');
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('lecture');
  });

  it('keeps newer typing and its debounce when an older server response commits', async () => {
    vi.useFakeTimers();
    const pending = new Map<string, () => void>();
    function ServerControls() {
      const inputValue = useLoaderData<string>();
      const [params] = useSearchParams();
      return <LibraryControls query={libraryParameters(params)} inputValue={inputValue}><input name="q" type="search" defaultValue={inputValue} /></LibraryControls>;
    }
    const router = createMemoryRouter([{ id: 'library', path: '/videos', loader: ({ request }) => {
      const q = new URL(request.url).searchParams.get('q') ?? '';
      return new Promise<string>(resolve => pending.set(q, () => resolve(q)));
    }, element: <ServerControls /> }], { initialEntries: ['/videos'], hydrationData: { loaderData: { library: '' } } });
    render(<RouterProvider router={router} />);
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'lec' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    fireEvent.change(search, { target: { value: 'lecture' } });
    await act(async () => { pending.get('lec')!(); });
    expect(search).toHaveValue('lecture');
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    expect(pending.has('lecture')).toBe(true);
    await act(async () => { pending.get('lecture')!(); });
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('lecture');
    expect(search).toHaveValue('lecture');
  });

  it('restores history input and cancels a pending draft on back navigation', async () => {
    vi.useFakeTimers();
    const router = createMemoryRouter([{ path: '/videos', element: <Controls /> }], { initialEntries: ['/videos?q=old', '/videos?q=new'], initialIndex: 1 });
    render(<RouterProvider router={router} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'unsent' } });
    await act(async () => { await router.navigate(-1); });
    expect(screen.getByRole('searchbox')).toHaveValue('old');
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('old');
  });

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

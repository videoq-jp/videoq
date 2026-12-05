import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useSearchParams } from 'react-router';
import { LibraryControls, useLibraryUpdate } from './LibraryControls';
import { VideoLibraryToolbar } from '../components/video/VideoLibraryToolbar';
import { libraryParameters } from '../lib/video-library-parameters';
import { LIBRARY_TOOLBAR_LABELS, type LibraryToolbarLabels } from '../lib/video-library-labels';
vi.unmock('react-router');
const labels = Object.fromEntries(LIBRARY_TOOLBAR_LABELS.map(key => [key, key])) as LibraryToolbarLabels;
function SortAction() {
  const update = useLibraryUpdate();
  return <button onClick={() => update({ ordering: 'title_asc' })}>Sort</button>;
}
function Controls({ snapshot }: { snapshot?: string } = {}) {
  const [params] = useSearchParams();
  const query = libraryParameters(params);
  return <LibraryControls query={query} inputValue={snapshot ?? params.get('q') ?? ''}><VideoLibraryToolbar labels={labels} searchQuery={params.get('q') ?? ''} statusFilter={query.status} selectedTagIds={query.tags} tags={[{ id: 2, name: 'Science', color: 'blue' }]} sortControl={<SortAction />} tagManagement={<button>Manage tags</button>} /></LibraryControls>;

}
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe('existing library toolbar with Server data', () => {
  function setup(entries = ['/videos?page=3&ordering=title_asc'], snapshot?: string) {
    vi.useFakeTimers();
    const router = createMemoryRouter([{ path: '/videos', element: <Controls snapshot={snapshot} /> }], { initialEntries: entries });
    render(<RouterProvider router={router} />);
    return { router, input: screen.getByRole('searchbox') };
  }
  const advance = async (ms = 250) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it('cancels a pending search and waits for IME confirmation, including long pauses', async () => {
    const { router, input } = setup();
    fireEvent.change(input, { target: { value: 'prefix' } });
    await advance(200);
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'k' } });
    await advance(1000);
    expect(router.state.location.search).toBe('?page=3&ordering=title_asc');
    fireEvent.change(input, { target: { value: 'か' } });
    await advance(1000);
    expect(router.state.location.search).toBe('?page=3&ordering=title_asc');
    fireEvent.compositionEnd(input, { data: 'か' });
    // Browsers can also dispatch a final change after compositionend.
    fireEvent.change(input, { target: { value: '科学' } });
    await advance(249);
    expect(router.state.location.search).toContain('page=3');
    await advance(1);
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('科学');
    expect(router.state.location.search).not.toContain('page=');
    expect(input).toHaveValue('科学');
  });

  it('searches on compositionend even without a subsequent change event', async () => {
    const { router, input } = setup();
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '日本語' } });
    fireEvent.compositionEnd(input, { data: '日本語' });
    await advance();
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('日本語');
  });

  it.each(['draft', 'composition'])('preserves a newer %s when an earlier search finishes loading', async mode => {
    vi.useFakeTimers();
    let finish!: () => void;
    const router = createMemoryRouter([{
      path: '/videos', element: <Controls />,
      loader: ({ request }) => new URL(request.url).searchParams.has('q') ? new Promise<void>(resolve => { finish = resolve; }) : null,
    }], { initialEntries: ['/videos'] });
    await act(async () => { render(<RouterProvider router={router} />); });
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'old' } });
    await advance();
    expect(router.state.navigation.state).toBe('loading');
    if (mode === 'composition') fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '新しい' } });
    await act(async () => { finish(); });
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('old');
    expect(input).toHaveValue('新しい');
    if (mode === 'composition') {
      await advance(1000);
      expect(router.state.navigation.state).toBe('idle');
      fireEvent.compositionEnd(input);
    }
    await advance();
    await act(async () => { finish(); });
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('新しい');
  });

  it('ignores lagging server input props and preserves debounce, deletion and clearing', async () => {
    const { router, input } = setup(undefined, '');
    fireEvent.change(input, { target: { value: 'abc' } });
    await advance(200);
    fireEvent.change(input, { target: { value: 'ab' } });
    await advance(200);
    expect(router.state.location.search).toContain('page=3');
    await advance(50);
    expect(input).toHaveValue('ab');
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('ab');
    fireEvent.change(input, { target: { value: '' } });
    await advance();
    expect(router.state.location.search).toBe('?ordering=title_asc');
  });

  it('does not overwrite a newer draft when delayed server props arrive', async () => {
    vi.useFakeTimers();
    function SnapshotControls() {
      const [snapshot, setSnapshot] = useState('');
      return <><Controls snapshot={snapshot} /><button onClick={() => setSnapshot('old')}>Deliver server snapshot</button></>;
    }
    const router = createMemoryRouter([{ path: '/videos', element: <SnapshotControls /> }], { initialEntries: ['/videos'] });
    render(<RouterProvider router={router} />);
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'old' } });
    await advance();
    fireEvent.change(input, { target: { value: 'new draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Deliver server snapshot' }));
    expect(input).toHaveValue('new draft');
    await advance();
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('new draft');
  });

  it('restores URL search on back/forward and cancels an unsent draft', async () => {
    const { router, input } = setup(['/videos?q=first', '/videos?q=second']);
    fireEvent.change(input, { target: { value: 'unsent' } });
    await act(async () => { await router.navigate(-1); });
    expect(input).toHaveValue('first');
    await advance();
    expect(router.state.location.search).toBe('?q=first');
    await act(async () => { await router.navigate(1); });
    expect(input).toHaveValue('second');
  });

  it('keeps IME text out of filter and sort navigation, then searches the confirmed text with current filters', async () => {
    const { router, input } = setup(['/videos?q=initial&page=3']);
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'k' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'filter.completed' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Science' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sort' })); });
    expect(new URLSearchParams(router.state.location.search)).toEqual(new URLSearchParams('q=initial&status=completed&tags=2&ordering=title_asc'));
    expect(input).toHaveValue('k');
    fireEvent.change(input, { target: { value: '科学' } });
    fireEvent.compositionEnd(input);
    await advance();
    expect(new URLSearchParams(router.state.location.search)).toEqual(new URLSearchParams('q=科学&status=completed&tags=2&ordering=title_asc'));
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

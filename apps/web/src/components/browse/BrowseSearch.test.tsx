import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useSearchParams } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { BrowseSearchProvider } from './BrowseSearch';
import { LibrarySearchForm } from '../video/LibrarySearchForm';
import { useBrowseSearchReset } from './browse-search-context';
import { updateLibrarySearch } from '../../lib/update-library-search';
vi.unmock('react-router');

function Controls() {
  const [params, setParams] = useSearchParams();
  const clear = useBrowseSearchReset();
  const fields = { label: 'Find videos', submitLabel: 'Search', value: params.get('q') ?? '', hiddenFields: [...params].filter(([key]) => key !== 'q' && key !== 'page') };
  return <>
    <LibrarySearchForm {...fields} placement="header" />
    <div>
      <LibrarySearchForm {...fields} />
      <button onClick={() => setParams(updateLibrarySearch(params, { status: "error" }))}>Errors</button>
      <button onClick={() => { clear?.(); setParams(updateLibrarySearch(params, { q: null, status: null, tags: null })); }}>Clear conditions</button>
    </div>
    <output data-testid="query">{params.toString()}</output>
  </>;
}
function mount(url: string) {
  const router = createMemoryRouter([{ path: '/videos', element: <BrowseSearchProvider><Controls /></BrowseSearchProvider> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return { router, header: document.getElementById('videos-query-header') as HTMLInputElement, main: document.getElementById('videos-query') as HTMLInputElement };
}

describe('responsive shared video search', () => {
  it('shares an unsent draft, retains conditions, then submits from either position', async () => {
    const { router, header, main } = mount('/videos?q=sent&tags=2&status=completed&page=3&extra=keep');
    fireEvent.input(header, { target: { value: 'draft' } });
    expect(main.value).toBe('draft');
    expect(router.state.location.search).toContain('q=sent');
    fireEvent.click(screen.getByText('Errors'));
    await waitFor(() => expect(router.state.location.search).toContain('status=error'));
    expect(router.state.location.search).toContain('q=sent');
    expect(main.value).toBe('draft'); expect(header.value).toBe('draft');
    fireEvent.submit(main.form!);
    await waitFor(() => expect(router.state.location.search).toContain('q=draft'));
    expect(router.state.location.search).toContain('tags=2');
    expect(router.state.location.search).toContain('extra=keep');
    expect(router.state.location.search).not.toContain('page=');
  });
  it('clears an unsent draft even when the committed query was already empty', async () => {
    const { header, main, router } = mount('/videos?ordering=title_asc&extra=keep');
    fireEvent.input(main, { target: { value: 'unsent' } });
    expect(header.value).toBe('unsent');
    fireEvent.click(screen.getByText('Clear conditions'));
    await waitFor(() => expect(header.value).toBe(''));
    expect(main.value).toBe('');
    expect(router.state.location.search).toContain('ordering=title_asc');
    expect(router.state.location.search).toContain('extra=keep');
  });
  it('restores both inputs on back and forward navigation', async () => {
    const { router, header, main } = mount('/videos?q=before');
    fireEvent.input(header, { target: { value: 'after' } });
    fireEvent.submit(header.form!);
    await waitFor(() => expect(router.state.location.search).toBe('?q=after'));
    await act(() => router.navigate(-1));
    expect(header.value).toBe('before'); expect(main.value).toBe('before');
    await act(() => router.navigate(1));
    expect(header.value).toBe('after'); expect(main.value).toBe('after');
    expect(header.id).not.toBe(main.id);
    expect(header.form).toHaveAttribute('method', 'get');
    expect(main.form).toHaveAttribute('method', 'get');
  });
});

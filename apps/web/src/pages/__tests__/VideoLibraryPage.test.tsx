import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import VideoLibraryPage from '../VideoLibraryPage'

const mockVideos = [
  { id: 1, title: 'Video 1', status: 'completed', file: 'test1.mp4', uploaded_at: '2024-01-01' },
  { id: 2, title: 'Video 2', status: 'pending', file: 'test2.mp4', uploaded_at: '2024-01-02' },
  { id: 3, title: 'Video 3', status: 'processing', file: 'test3.mp4', uploaded_at: '2024-01-03' },
  { id: 4, title: 'Video 4', status: 'indexing', file: 'test4.mp4', uploaded_at: '2024-01-04' },
]

const mockFetchNextPage = vi.fn()
const mockUseVideos = vi.fn()

let mockHasNextPage = false
let mockIsFetchingNextPage = false
let mockTotalCount = 4

vi.mock('@/hooks/useVideos', () => ({
  useVideos: (params: unknown) => mockUseVideos(params),
  IN_PROGRESS_STATUSES: ['pending', 'processing', 'indexing', 'uploading'],
}))

vi.mock('@/hooks/useVideoStats', () => ({
  useVideoStatusCounts: () => ({
    stats: {
      total: 4,
      completed: 1,
      pending: 1,
      processing: 1,
      indexing: 1,
      error: 0,
      uploading: 0,
    },
    isLoading: false,
  }),
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 1, username: 'testuser', video_count: 3 },
    isLoading: false,
  }),
}))

// The tag filter row — and the "manage tags" button inside it — only renders
// when there is at least one tag, so tests that need it override this.
const mockTags: { value: unknown[] } = { value: [] }

vi.mock('@/hooks/useTags', () => ({
  useTags: () => ({
    tags: mockTags.value,
  }),
}))

const uploadLifetime = vi.hoisted(() => ({ mount: vi.fn(), unmount: vi.fn() }))
vi.mock('@/components/video/VideoUploadModal', async () => {
  const { useEffect } = await import('react')
  return {
    VideoUploadModal: ({ isOpen, onClose }: { isOpen: boolean, onClose: () => void }) => {
      useEffect(() => { uploadLifetime.mount(); return () => uploadLifetime.unmount() }, [])
      return isOpen ? (
        <div data-testid="upload-modal">
          <button onClick={onClose}>Close</button>
        </div>
      ) : null
    },
  }
})

vi.mock('@/components/video/VideoCard', () => ({
  VideoCard: ({ video }: { video: { title: string } }) => (
    <div data-testid="video-card">{video.title}</div>
  ),
}))

vi.mock('@/components/video/TagManagementModal', () => ({
  // The outer marker reports that the component is mounted at all, which is
  // what decides whether its useTags state survives a close.
  TagManagementModal: ({ isOpen }: { isOpen: boolean }) => (
    <div data-testid="tag-modal-mounted">{isOpen ? <div data-testid="tag-modal" /> : null}</div>
  ),
}))

describe('VideoLibraryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFetchNextPage.mockClear()
    mockHasNextPage = false
    mockIsFetchingNextPage = false
    mockTotalCount = 4
    mockTags.value = []
    globalThis.__setMockSearchParams('')
    globalThis.__getMockSetSearchParams().mockClear()
    mockUseVideos.mockImplementation(() => ({
      videos: mockVideos,
      isLoading: false,
      error: null,
      hasNextPage: mockHasNextPage,
      fetchNextPage: mockFetchNextPage,
      isFetchingNextPage: mockIsFetchingNextPage,
      totalCount: mockTotalCount,
      sentinelRef: vi.fn(),
    }))
  })

  afterEach(() => {
    globalThis.__setMockLanguage('en')
  })

  it('should render page title', () => {
    render(<VideoLibraryPage />)

    expect(screen.getByText('videos.list.title')).toBeInTheDocument()
  })

  it('should render video count subtitle using totalCount', () => {
    render(<VideoLibraryPage />)

    expect(screen.getByText('videos.list.managingCount {"count":4}')).toBeInTheDocument()
  })

  it.each([
    { isLoading: true, error: null, expected: 'videos.list.countLoading' },
    { isLoading: false, error: 'unavailable', expected: 'videos.list.countUnavailable' },
  ])('does not present an unknown count as zero: $expected', ({ isLoading, error, expected }) => {
    mockUseVideos.mockImplementation(() => ({
      videos: [], isLoading, error, isFetchingNextPage: false, totalCount: 0, sentinelRef: vi.fn(),
    }))
    render(<VideoLibraryPage />)
    const headingGroup = screen.getByRole('heading', { name: 'videos.list.title' }).closest('hgroup')!
    expect(within(headingGroup).getByText(expected)).toBeInTheDocument()
    expect(screen.queryByText('videos.list.managingCount {"count":0}')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'videos.list.emptyTitle' })).not.toBeInTheDocument()
  })

  it.each([
    { page: false, succeeds: true, leave: false },
    { page: false, succeeds: false, leave: false },
    { page: false, succeeds: true, leave: true },
    { page: true, succeeds: true, leave: false },
    { page: true, succeeds: false, leave: false },
  ])('retries failed results without duplicate requests or stolen focus: %j', async ({ page, succeeds, leave }) => {
    let finish!: (result: { isSuccess: boolean }) => void
    const pending = new Promise<{ isSuccess: boolean }>(resolve => { finish = resolve })
    const refetch = vi.fn(() => pending)
    const fetchNextPage = vi.fn(() => pending)
    const state = { videos: page ? mockVideos : [], isLoading: false, error: 'private upstream details' as string | null,
      isFetching: false, isFetchNextPageError: page, isFetchingNextPage: false,
      totalCount: page ? 30 : 0, sentinelRef: vi.fn(), refetch, fetchNextPage }
    mockUseVideos.mockImplementation(() => state)
    globalThis.__setMockSearchParams('q=kept&tags=2&ordering=title_asc')
    const view = () => <><button>Outside results</button><VideoLibraryPage /></>
    const root = render(view())
    const results = within(screen.getByRole('region', { name: 'videos.list.resultsLabel' }))
    const firstCard = screen.queryAllByTestId('video-card')[0]
    expect(screen.queryByText('private upstream details')).not.toBeInTheDocument()
    const retry = results.getByRole('button', { name: 'settings.retry' })
    retry.focus()
    fireEvent.click(retry)
    fireEvent.click(retry)
    const busy = await results.findByRole('button', { name: 'common.messages.loading' })
    expect(busy).toBe(retry)
    expect(busy).not.toBeDisabled()
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    expect(busy).toHaveAccessibleDescription('common.labels.retryUnavailable')
    expect(page ? fetchNextPage : refetch).toHaveBeenCalledTimes(1)
    expect(page ? refetch : fetchNextPage).not.toHaveBeenCalled()
    state.error = null
    state.isLoading = !page
    root.rerender(view())
    expect(results.getByRole('button', { name: 'common.messages.loading' })).toBe(retry)
    expect(screen.queryByRole('heading', { name: 'videos.list.noMatch' })).not.toBeInTheDocument()
    if (leave) screen.getByRole('button', { name: 'Outside results' }).focus()
    state.error = succeeds ? null : 'still unavailable'
    state.isLoading = false
    if (succeeds) state.videos = mockVideos
    await act(async () => { finish({ isSuccess: succeeds }); await pending; root.rerender(view()) })
    if (leave) expect(screen.getByRole('button', { name: 'Outside results' })).toHaveFocus()
    else if (succeeds) await waitFor(() => expect(screen.getByRole('region', { name: 'videos.list.resultsLabel' })).toHaveFocus())
    else await waitFor(() => expect(results.getByRole('button', { name: 'settings.retry' })).toHaveFocus())
    if (page) expect(screen.getAllByTestId('video-card')[0]).toBe(firstCard)
    expect(globalThis.__getMockSetSearchParams()).not.toHaveBeenCalled()
  })

  it('mounts the tag management modal only while it is open', async () => {
    mockTags.value = [{ id: 1, name: 'Tag 1', color: 'red', video_count: 0 }]

    render(<VideoLibraryPage />)

    // Kept mounted, its useTags state — including a failed delete's error —
    // would survive a close and greet the user again on reopen.
    expect(screen.queryByTestId('tag-modal-mounted')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('videos.list.details'))
    fireEvent.click(screen.getByText('videos.list.manageTags'))

    expect(await screen.findByTestId('tag-modal-mounted')).toBeInTheDocument()
    expect(screen.getByTestId('tag-modal')).toBeInTheDocument()
  })

  it('should render upload button', () => {
    render(<VideoLibraryPage />)

    expect(screen.getByText('videos.list.uploadButton')).toBeInTheDocument()
  })

  it('keeps management statistics out of the video browsing page', () => {
    render(<VideoLibraryPage />)
    expect(screen.queryByText('videos.list.statsRow.all')).not.toBeInTheDocument()
    expect(screen.queryByText('videos.list.statsRow.completed')).not.toBeInTheDocument()
  })

  it('should render video list', () => {
    render(<VideoLibraryPage />)

    expect(screen.getByText('Video 1')).toBeInTheDocument()
    expect(screen.getByText('Video 2')).toBeInTheDocument()
    expect(screen.getByText('Video 3')).toBeInTheDocument()
    expect(screen.getByText('Video 4')).toBeInTheDocument()
  })

  it('should pass URL filters to useVideos on initial render', () => {
    globalThis.__setMockSearchParams('q=python&status=completed&ordering=title_asc&tags=2,1')

    render(<VideoLibraryPage />)

    expect(mockUseVideos).toHaveBeenCalledWith({
      tagIds: [1, 2],
      q: 'python',
      status: 'completed',
      ordering: 'title_asc',
    })
  })

  it('ignores malformed tag IDs without losing valid filters', () => {
    globalThis.__setMockSearchParams('tags=2,1suffix,1.5,-1,0,9007199254740993,1e100,1e2,0x10,0003,2')
    render(<VideoLibraryPage />)
    expect(mockUseVideos).toHaveBeenCalledWith(expect.objectContaining({ tagIds: [2, 3] }))
  })

  it('should map the processing URL filter to all in-progress API statuses', () => {
    globalThis.__setMockSearchParams('status=processing')

    render(<VideoLibraryPage />)

    expect(mockUseVideos).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'pending,processing,indexing,uploading',
      }),
    )
  })

  it('should update the URL when filters change', () => {
    render(<VideoLibraryPage />)

    fireEvent.change(screen.getByRole('searchbox', { name: 'videos.list.searchPlaceholder' }), {
      target: { value: 'django' },
    })
    expect(globalThis.__getMockSetSearchParams()).not.toHaveBeenCalled()
    fireEvent.submit(screen.getByRole('search'))
    let lastCall = globalThis.__getMockSetSearchParams().mock.calls.at(-1)
    expect(lastCall?.[0].toString()).toBe('q=django')
    expect(lastCall?.[1]).toEqual({ replace: false, preventScrollReset: true })

    fireEvent.click(screen.getByText('videos.list.details'))
    fireEvent.click(screen.getByText('videos.list.filter.completed'))
    lastCall = globalThis.__getMockSetSearchParams().mock.calls.at(-1)
    expect(lastCall?.[0].toString()).toBe('status=completed')
    expect(lastCall?.[1]).toEqual({ replace: false, preventScrollReset: true })
  })

  it('should open upload modal when upload button is clicked', async () => {
    render(<VideoLibraryPage />)

    const uploadButton = screen.getByText('videos.list.uploadButton')
    fireEvent.click(uploadButton)

    expect(await screen.findByTestId('upload-modal')).toBeInTheDocument()
  })

  it('loads the upload form on demand and retains its lifetime across closing and reopening', async () => {
    render(<VideoLibraryPage />)

    expect(uploadLifetime.mount).not.toHaveBeenCalled()
    const uploadButton = screen.getByText('videos.list.uploadButton')
    fireEvent.click(uploadButton)

    expect(await screen.findByTestId('upload-modal')).toBeInTheDocument()

    const closeButton = screen.getByText('Close')
    fireEvent.click(closeButton)

    await waitFor(() => {
      expect(screen.queryByTestId('upload-modal')).not.toBeInTheDocument()
    })
    expect(uploadLifetime.mount).toHaveBeenCalledTimes(1)
    expect(uploadLifetime.unmount).not.toHaveBeenCalled()
    fireEvent.click(uploadButton)
    expect(await screen.findByTestId('upload-modal')).toBeInTheDocument()
    expect(uploadLifetime.mount).toHaveBeenCalledTimes(1)
  })

  it('opens from the upload URL and retains the form instance after a URL-driven close', async () => {
    globalThis.__setMockSearchParams('q=kept&tags=2&upload=true')
    const root = render(<VideoLibraryPage />)
    expect(await screen.findByTestId('upload-modal')).toBeInTheDocument()
    expect(uploadLifetime.mount).toHaveBeenCalledTimes(1)
    globalThis.__setMockSearchParams('q=kept&tags=2')
    root.rerender(<VideoLibraryPage />)
    expect(screen.queryByTestId('upload-modal')).not.toBeInTheDocument()
    expect(uploadLifetime.unmount).not.toHaveBeenCalled()
    globalThis.__setMockSearchParams('q=kept&tags=2&upload=true')
    root.rerender(<VideoLibraryPage />)
    expect(await screen.findByTestId('upload-modal')).toBeInTheDocument()
    expect(uploadLifetime.mount).toHaveBeenCalledTimes(1)
  })

  it('keeps selected filters in the optional details panel', () => {
    globalThis.__setMockSearchParams('status=completed')
    render(<VideoLibraryPage />)
    fireEvent.click(screen.getByText('videos.list.details'))
    expect(screen.getByRole('button', { name: 'videos.list.filter.completed' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('should not render load more button', () => {
    render(<VideoLibraryPage />)

    expect(screen.queryByText('videos.list.loadMore')).not.toBeInTheDocument()
  })

  it('should render infinite scroll sentinel element', () => {
    render(<VideoLibraryPage />)

    expect(screen.getByTestId('infinite-scroll-sentinel')).toBeInTheDocument()
  })

  it('should show loading text when isFetchingNextPage is true', () => {
    mockIsFetchingNextPage = true
    render(<VideoLibraryPage />)

    expect(screen.getByText('videos.list.loadingMore')).toBeInTheDocument()
  })

})

describe('VideoLibraryPage - Upload Limit', () => {
  beforeEach(() => {
    mockHasNextPage = false
    mockIsFetchingNextPage = false
    mockTotalCount = 4
  })

  it('should show upload button', () => {
    render(<VideoLibraryPage />)

    const uploadButton = screen.getByText('videos.list.uploadButton')
    expect(uploadButton).toBeInTheDocument()
  })

  describe('empty states', () => {
    const emptyVideos = () => mockUseVideos.mockImplementation(() => ({
      videos: [],
      isLoading: false,
      error: null,
      isFetchingNextPage: false,
      totalCount: 0,
      sentinelRef: vi.fn(),
    }))

    it('leads a new user to the first upload instead of empty stats and filters', async () => {
      emptyVideos()
      render(<VideoLibraryPage />)

      expect(screen.getByRole('heading', { name: 'videos.list.emptyTitle' })).toBeInTheDocument()
      expect(screen.queryByText('videos.list.statsRow.all')).not.toBeInTheDocument()
      expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()

      const [, emptyStateUpload] = screen.getAllByRole('button', { name: 'videos.list.uploadButton' })
      fireEvent.click(emptyStateUpload)
      expect(await screen.findByTestId('upload-modal')).toBeInTheDocument()
    })

    it('keeps tag management reachable when tags remain without videos', () => {
      emptyVideos()
      mockTags.value = [{ id: 1, name: 'Tag 1', color: 'red', video_count: 0 }]
      render(<VideoLibraryPage />)

      expect(screen.getByRole('heading', { name: 'videos.list.emptyTitle' })).toBeInTheDocument()
      expect(screen.getByText('videos.list.manageTags')).toBeInTheDocument()
    })

    it('offers to clear filters when nothing matches', () => {
      emptyVideos()
      globalThis.__setMockSearchParams('q=python&status=completed')
      render(<VideoLibraryPage />)

      expect(screen.getByRole('heading', { name: 'videos.list.noMatch' })).toBeInTheDocument()
      fireEvent.click(within(screen.getByRole('heading', { name: 'videos.list.noMatch' }).closest('section')!).getByRole('button', { name: 'videos.list.clearFilters' }))

      const [next] = globalThis.__getMockSetSearchParams().mock.lastCall!
      expect(next.toString()).toBe('')
    })
  })
})

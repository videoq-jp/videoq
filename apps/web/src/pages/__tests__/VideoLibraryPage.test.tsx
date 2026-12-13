import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import VideoLibraryPage from '@/pages/VideoLibraryPage'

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
    status: 'authenticated',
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

vi.mock('@/components/video/VideoUploadModal', () => ({
  VideoUploadModal: ({ isOpen, onClose }: { isOpen: boolean, onClose: () => void }) =>
    isOpen ? (
      <div data-testid="upload-modal">
        <button onClick={onClose}>Close</button>
      </div>
    ) : null,
}))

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

  it('keeps Japanese composition out of the search URL until confirmation', () => {
    const view = render(<VideoLibraryPage />)
    const input = screen.getByRole('searchbox')
    const setSearchParams = globalThis.__getMockSetSearchParams()
    fireEvent.compositionStart(input)
    fireEvent.change(input, { target: { value: 'k' } })
    expect(input).toHaveValue('k')
    expect(setSearchParams).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: '科学' } })
    fireEvent.compositionEnd(input)
    expect(setSearchParams).toHaveBeenCalled()
    const next = setSearchParams.mock.calls.at(-1)?.[0] as URLSearchParams
    expect(next.get('q')).toBe('科学')
    globalThis.__setMockSearchParams(next.toString())
    view.rerender(<VideoLibraryPage />)
    expect(input).toHaveValue('科学')
  })

  it('should render page title', () => {
    render(<VideoLibraryPage />)

    expect(screen.getByText('videos.list.title')).toBeInTheDocument()
  })

  it('should render video count subtitle using totalCount', () => {
    render(<VideoLibraryPage />)

    expect(screen.getByText('videos.list.managingCount {"count":4}')).toBeInTheDocument()
  })

  it('mounts the tag management modal only while it is open', () => {
    mockTags.value = [{ id: 1, name: 'Tag 1', color: 'red', video_count: 0 }]

    render(<VideoLibraryPage />)

    // Kept mounted, its useTags state — including a failed delete's error —
    // would survive a close and greet the user again on reopen.
    expect(screen.queryByTestId('tag-modal-mounted')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('videos.list.manageTags'))

    expect(screen.getByTestId('tag-modal-mounted')).toBeInTheDocument()
    expect(screen.getByTestId('tag-modal')).toBeInTheDocument()
  })

  it('should render upload button', () => {
    render(<VideoLibraryPage />)

    expect(screen.getByText('videos.list.uploadButton')).toBeInTheDocument()
  })

  it('should render stats cards', () => {
    render(<VideoLibraryPage />)

    expect(screen.getByText('videos.list.statsRow.all')).toBeInTheDocument()
    expect(screen.getByText('videos.list.statsRow.completed')).toBeInTheDocument()
    expect(screen.getByText('videos.list.statsRow.pending')).toBeInTheDocument()
    expect(screen.getByText('videos.list.statsRow.processing')).toBeInTheDocument()
    expect(screen.getByText('videos.list.statsRow.indexing')).toBeInTheDocument()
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

    fireEvent.change(screen.getByLabelText('videos.list.searchPlaceholder'), {
      target: { value: 'django' },
    })
    let lastCall = globalThis.__getMockSetSearchParams().mock.calls.at(-1)
    expect(lastCall?.[0].toString()).toBe('q=django')
    expect(lastCall?.[1]).toEqual({ replace: true })

    fireEvent.click(screen.getByText('videos.list.filter.completed'))
    lastCall = globalThis.__getMockSetSearchParams().mock.calls.at(-1)
    expect(lastCall?.[0].toString()).toBe('status=completed')
    expect(lastCall?.[1]).toEqual({ replace: true })
  })

  it('should open upload modal when upload button is clicked', () => {
    render(<VideoLibraryPage />)

    const uploadButton = screen.getByText('videos.list.uploadButton')
    fireEvent.click(uploadButton)

    expect(screen.getByTestId('upload-modal')).toBeInTheDocument()
  })

  it('should close upload modal when close is clicked', async () => {
    render(<VideoLibraryPage />)

    const uploadButton = screen.getByText('videos.list.uploadButton')
    fireEvent.click(uploadButton)

    expect(screen.getByTestId('upload-modal')).toBeInTheDocument()

    const closeButton = screen.getByText('Close')
    fireEvent.click(closeButton)

    await waitFor(() => {
      expect(screen.queryByTestId('upload-modal')).not.toBeInTheDocument()
    })
  })

  it('should display stat values correctly', () => {
    render(<VideoLibraryPage />)

    const statCards = screen.getAllByText(/^\d+$/)
    expect(statCards.length).toBeGreaterThan(0)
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

    it('leads a new user to the first upload instead of empty stats and filters', () => {
      emptyVideos()
      render(<VideoLibraryPage />)

      expect(screen.getByRole('heading', { name: 'videos.list.emptyTitle' })).toBeInTheDocument()
      expect(screen.queryByText('videos.list.statsRow.all')).not.toBeInTheDocument()
      expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()

      const [, emptyStateUpload] = screen.getAllByRole('button', { name: 'videos.list.uploadButton' })
      fireEvent.click(emptyStateUpload)
      expect(screen.getByTestId('upload-modal')).toBeInTheDocument()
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
      fireEvent.click(screen.getByRole('button', { name: 'videos.list.clearFilters' }))

      const [next] = globalThis.__getMockSetSearchParams().mock.lastCall!
      expect(next.toString()).toBe('')
    })
  })
})

import { trpcMock } from '@test/trpc'
import { courseFixture, courseVideoFixture } from '@test/fixtures'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { useQueryClient } from '@tanstack/react-query'
import { trpc } from '@/lib/trpc'
import SharePage from '@/pages/SharePage'

const getSharedCourse = trpcMock('courses.shared')

// <video> has no role or accessible name, so the player is looked up by tag (TESTING.md exception).
/* eslint-disable no-restricted-syntax, testing-library/no-node-access -- <video>/<iframe> player has no role or accessible name */
const playerVideo = (container: HTMLElement) => container.querySelector('video')
// The YouTube player is an embedded <iframe> (third-party content) that shares its title with the video list.
const playerIframe = (container: HTMLElement) => container.querySelector('iframe')
/* eslint-enable no-restricted-syntax, testing-library/no-node-access */
// The course details column is an unnamed scroll container checked for scrollTop (TESTING.md exception);
// it is reached from the main landmark instead of by tag.
// eslint-disable-next-line testing-library/no-node-access -- unnamed scroll column inside the main landmark, checked via scrollTop
const detailsColumn = () => screen.getByRole('main').firstElementChild!

const mockCourse = courseFixture({
  id: 1,
  name: 'Shared Course',
  description: 'Shared Description',
  videos: [
    courseVideoFixture({ id: 1, title: 'Shared Video 1', description: 'Desc 1', status: 'completed', file: 'video1.mp4', source_type: 'uploaded', order: 0 }),
    courseVideoFixture({ id: 2, title: 'Shared Video 2', description: '', status: 'completed', file: 'video2.mp4', source_type: 'uploaded', order: 1 }),
  ],
})
const mockVideos = mockCourse.videos!

vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router')
  return {
    ...actual,
    useParams: () => ({ token: 'test-share-token' }),
  }
})

vi.mock('@/components/chat/ChatPanel', () => ({
  ChatPanel: ({ onVideoPlay }: { onVideoPlay: (id: number, time: string) => void }) => (
    <div role="region" aria-label="chat-panel"><button onClick={() => onVideoPlay(1, '00:02:00')}>Play citation</button></div>
  ),
}))

describe('SharePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    globalThis.__setTrpcHandler('courses.shared', getSharedCourse)
    getSharedCourse.mockResolvedValue(mockCourse)
  })

  afterEach(() => {
    globalThis.__setMockLanguage('en')
  })

  it('should render course name', async () => {
    render(<SharePage />)

    await waitFor(() => {
      expect(screen.getAllByText('Shared Course').length).toBeGreaterThan(0)
    })
  })

  it('renders malicious course and video metadata as text', async () => {
    const payload = '<img src=x onerror="alert(1)"><script>alert(1)</script>'
    getSharedCourse.mockResolvedValue({ ...mockCourse, name: payload, description: payload,
      videos: [{ ...mockVideos[0], title: payload, description: payload }] })
    const { container } = render(<SharePage />)
    await screen.findByRole('heading', { name: payload, level: 1 })
    expect(screen.getAllByText(payload).length).toBeGreaterThan(1)
    /* eslint-disable no-restricted-syntax, testing-library/no-container, testing-library/no-node-access -- security check that must scan all markup */
    expect(container.querySelector('script,img[src=x],iframe,object,embed')).toBeNull()
    for (const element of container.querySelectorAll('*')) {
      expect(element.getAttributeNames().filter(name => /^on/i.test(name))).toEqual([])
    }
    /* eslint-enable no-restricted-syntax, testing-library/no-container, testing-library/no-node-access */
  })

  it('should render video list', async () => {
    render(<SharePage />)

    const first = await screen.findByRole('button', { name: /Shared Video 1/ })
    const second = screen.getByRole('button', { name: /Shared Video 2/ })
    expect(first).toHaveAttribute('aria-pressed', 'true')
    expect(second).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(second)
    expect(first).toHaveAttribute('aria-pressed', 'false')
    expect(second).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps one chat panel mounted across responsive layouts and mobile tabs', async () => {
    render(<SharePage />)

    const panel = await screen.findByRole('region', { name: 'chat-panel' })
    try {
      for (const width of [390, 1280, 390]) {
        vi.stubGlobal('innerWidth', width)
        fireEvent(window, new Event('resize'))
        expect(screen.getByRole('region', { name: 'chat-panel' })).toBe(panel)
      }
      vi.stubGlobal('innerWidth', 390)
      fireEvent(window, new Event('resize'))
      for (const tab of ['videos', 'overview', 'assistant']) {
        fireEvent.click(screen.getByRole('tab', { name: `videos.shared.tabs.${tab}` }))
        expect(screen.getByRole('tab', { name: `videos.shared.tabs.${tab}` })).toHaveAttribute('aria-selected', 'true')
        expect(screen.getByRole('region', { name: 'chat-panel' })).toBe(panel)
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('opens on the assistant tab and switches panels by keyboard', async () => {
    render(<SharePage />)

    const assistant = await screen.findByRole('tab', { name: 'videos.shared.tabs.assistant' })
    const videos = screen.getByRole('tab', { name: 'videos.shared.tabs.videos' })
    expect(assistant).toHaveAttribute('aria-selected', 'true')
    expect(assistant).toHaveAttribute('tabindex', '0')
    expect(videos).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('tabpanel', { name: 'videos.shared.tabs.assistant' })).toContainElement(await screen.findByRole('region', { name: 'chat-panel' }))
    expect(screen.getByRole('tab', { name: 'videos.shared.tabs.overview' })).toBeInTheDocument()

    fireEvent.keyDown(assistant, { key: 'ArrowLeft' })
    expect(videos).toHaveAttribute('aria-selected', 'true')
    expect(videos).toHaveFocus()
    expect(screen.getByRole('tabpanel', { name: 'videos.shared.tabs.videos' })).not.toHaveClass('invisible')
    // The hidden panel stays mounted (the answer and scroll survive tab switches); jsdom has no CSS, so `invisible` is the signal (TESTING.md).
    expect(screen.getByRole('tabpanel', { name: 'videos.shared.tabs.assistant' })).toHaveClass('invisible')
    fireEvent.keyDown(videos, { key: 'End' })
    expect(assistant).toHaveFocus()
  })

  it('keeps the learning tabs under the player across desktop and mobile', async () => {
    try {
      render(<SharePage />)
      expect(await screen.findByText('Desc 1')).toBeInTheDocument()
      expect(screen.getByText('Shared Description')).toBeInTheDocument()

      vi.stubGlobal('innerWidth', 390)
      fireEvent(window, new Event('resize'))
      const overview = screen.getByRole('tab', { name: 'videos.shared.tabs.overview' })
      expect(screen.getAllByText('Desc 1')).toHaveLength(1)
      fireEvent.click(overview)
      expect(screen.getByRole('tabpanel', { name: 'videos.shared.tabs.overview' })).toHaveTextContent('Desc 1')

      // Learning tabs remain available at every viewport width.
      vi.stubGlobal('innerWidth', 1280)
      fireEvent(window, new Event('resize'))
      expect(screen.getByRole('tab', { name: 'videos.shared.tabs.assistant' })).toHaveAttribute('aria-selected', 'true')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps the overview and Q&A tabs when descriptions are empty', async () => {
    getSharedCourse.mockResolvedValue({ ...mockCourse, description: '', videos: [{ ...mockVideos[1] }] })
    try {
      vi.stubGlobal('innerWidth', 390)
      render(<SharePage />)
      await screen.findByRole('tab', { name: 'videos.shared.tabs.assistant' })
      expect(screen.getByRole('tab', { name: 'videos.shared.tabs.overview' })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' })).toBeInTheDocument()
      expect(await screen.findByText('qa.noOverview')).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('scrolls the player back into view when a citation is played', async () => {
    getSharedCourse.mockResolvedValue({ ...mockCourse, videos: mockVideos.map(video => ({
      ...video, file: null, source_type: 'youtube', youtube_embed_url: `https://www.youtube.com/embed/video${video.id}`,
    })) })
    render(<SharePage />)
    const citation = await screen.findByRole('button', { name: 'Play citation' })
    const details = detailsColumn()
    details.scrollTop = 300
    fireEvent.click(citation)
    expect(details.scrollTop).toBe(0)
  })

  it('should select first video by default', async () => {
    const { container } = render(<SharePage />)

    await waitFor(() => {
      // First video title should appear in player header
      const titles = screen.getAllByText('Shared Video 1')
      expect(titles.length).toBeGreaterThan(0)
    })
    const player = playerVideo(container)!
    expect(new URL(player.src).searchParams.get('share_slug')).toBe('test-share-token')
  })

  it('keeps the player and chat mounted while the shared course refreshes', async () => {
    const { result } = renderHook(() => useQueryClient())
    const { container } = render(<SharePage />)
    const chat = await screen.findByRole('region', { name: 'chat-panel' })
    const player = playerVideo(container)!
    player.currentTime = 45
    let finish!: (course: typeof mockCourse) => void
    getSharedCourse.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    let refresh!: Promise<void>
    act(() => { refresh = result.current.invalidateQueries(trpc.courses.shared.pathFilter()) })
    await waitFor(() => expect(getSharedCourse).toHaveBeenCalledTimes(2))
    expect(playerVideo(container)).toBe(player)
    expect(screen.getByRole('region', { name: 'chat-panel' })).toBe(chat)
    await act(async () => { finish(mockCourse); await refresh })
    expect(playerVideo(container)).toBe(player)
    expect(player.currentTime).toBe(45)
  })

  it('clears citation playback when manually selecting another YouTube video', async () => {
    getSharedCourse.mockResolvedValue({ ...mockCourse, videos: mockVideos.map(video => ({
      ...video, file: null, source_type: 'youtube', youtube_embed_url: `https://www.youtube.com/embed/video${video.id}`,
    })) })
    const { container } = render(<SharePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Play citation' }))
    expect(playerIframe(container)).toHaveAttribute('src', 'https://www.youtube.com/embed/video1?autoplay=1&start=120')
    fireEvent.click(screen.getByText('Shared Video 2'))
    expect(playerIframe(container)).toHaveAttribute('src', 'https://www.youtube.com/embed/video2')
    fireEvent.click(screen.getByText('Shared Video 1'))
    expect(playerIframe(container)).toHaveAttribute('src', 'https://www.youtube.com/embed/video1')
  })

  it('restarts YouTube playback each time the same citation is clicked', async () => {
    getSharedCourse.mockResolvedValue({ ...mockCourse, videos: mockVideos.map(video => ({
      ...video, file: null, source_type: 'youtube', youtube_embed_url: `https://www.youtube.com/embed/video${video.id}`,
    })) })
    const { container, rerender } = render(<SharePage />)
    const citation = await screen.findByRole('button', { name: 'Play citation' })
    for (let attempt = 0; attempt < 3; attempt++) {
      const previous = playerIframe(container)
      fireEvent.click(citation)
      const current = playerIframe(container)
      expect(current).not.toBe(previous)
      expect(current).toHaveAttribute('src', 'https://www.youtube.com/embed/video1?autoplay=1&start=120')
      rerender(<SharePage />)
      expect(playerIframe(container)).toBe(current)
    }
  })

  it('should load shared course on mount', async () => {
    render(<SharePage />)

    await waitFor(() => {
      expect(getSharedCourse).toHaveBeenCalledWith({ slug: 'test-share-token' })
    })
  })

  it('should not autoplay youtube video on initial render', async () => {
    const youtubeCourse = {
      ...mockCourse,
      videos: [
        courseVideoFixture({
          id: 1,
          title: 'Shared Video 1',
          description: 'Desc 1',
          status: 'completed',
          file: null,
          source_type: 'youtube',
          youtube_embed_url: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
          order: 0,
        }),
      ],
    }
    getSharedCourse.mockResolvedValue(youtubeCourse)

    const { container } = render(<SharePage />)

    await waitFor(() => {
      expect(playerIframe(container)).toHaveAttribute('src', 'https://www.youtube.com/embed/dQw4w9WgXcQ')
    })
  })


})

describe('SharePage - Error Handling', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    globalThis.__setTrpcHandler('courses.shared', getSharedCourse)
  })

  it('should display error message when share link is invalid', async () => {
    getSharedCourse.mockRejectedValue(new Error('Not found'))

    render(<SharePage />)

    await waitFor(() => {
      expect(screen.getByText('common.messages.shareLoadFailed')).toBeInTheDocument()
    })
  })
})

describe('SharePage - Empty Course', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    globalThis.__setTrpcHandler('courses.shared', getSharedCourse)
    const emptyCourse = { ...mockCourse, videos: [] }
    getSharedCourse.mockResolvedValue(emptyCourse)
  })

  it('should display no videos message when course is empty', async () => {
    render(<SharePage />)

    await waitFor(() => {
      expect(screen.getByText('videos.shared.noVideos')).toBeInTheDocument()
    })
  })
})

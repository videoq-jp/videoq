import { act, render, renderHook, screen, fireEvent, waitFor } from '@testing-library/react'
import { useQueryClient } from '@tanstack/react-query'
import { trpc } from '@/lib/trpc'
import VideoCoursesPage from '../VideoCoursesPage'
import { useI18nNavigate } from '@/lib/i18n'

let mockNavigate: ReturnType<typeof vi.fn>

const mockCourses = [
  { id: 1, name: 'Course 1', description: 'Description 1', display_order: 0, created_at: '2024-01-01', video_count: 5 },
  { id: 2, name: 'Course 2', description: '', display_order: 1, created_at: '2024-01-02', video_count: 0 },
]

type MockGroup = (typeof mockCourses)[number]

const mockPaginatedGroups = (data: MockGroup[] = mockCourses) => ({
  data,
  meta: {
    total: data.length,
    limit: 24,
    offset: 0,
  },
})

const trpcApi = vi.hoisted(() => ({
  listCourses: vi.fn(),
  createCourse: vi.fn(),
  reorderCourses: vi.fn(),
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 1, username: 'testuser' },
    isLoading: false,
  }),
}))

describe('VideoCoursesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    globalThis.__setTrpcHandler('courses.list', input => trpcApi.listCourses(input))
    globalThis.__setTrpcHandler('courses.create', input => trpcApi.createCourse(input))
    globalThis.__setTrpcHandler('courses.reorder', input => trpcApi.reorderCourses(input))
    mockNavigate = useI18nNavigate() as ReturnType<typeof vi.fn>
    trpcApi.listCourses.mockResolvedValue(mockPaginatedGroups())
    trpcApi.reorderCourses.mockResolvedValue({ courseIds: [2, 1] })
  })

  afterEach(() => {
    globalThis.__setMockLanguage('en')
  })

  it('should render page title', async () => {
    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('videos.courses.title')).toBeInTheDocument()
    })
  })

  it('should render create button', async () => {
    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('videos.courses.create')).toBeInTheDocument()
    })
  })

  it('should load and display courses', async () => {
    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('Course 1')).toBeInTheDocument()
      expect(screen.getByText('Course 2')).toBeInTheDocument()
    })
  })

  it('links the primary title independently of ordering controls', async () => {
    render(<VideoCoursesPage />)
    const title = await screen.findByRole('link', { name: 'Course 1' })
    expect(title).toHaveAttribute('href', '/videos/courses/1')
    expect(title.querySelector('button,input')).toBeNull()
  })

  it('should display video count for each course', async () => {
    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getAllByText(/videos\.courses\.videoCount/).length).toBeGreaterThan(0)
    })
  })

  it('should display empty message when no courses', async () => {
    trpcApi.listCourses.mockResolvedValue(mockPaginatedGroups([]))

    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('videos.courses.empty')).toBeInTheDocument()
    })
    expect(screen.getByText('videos.courses.emptyDescription')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'videos.goToLibrary' })).toHaveAttribute('href', '/videos')
  })

  it('should open create modal when create button is clicked', async () => {
    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('videos.courses.create')).toBeInTheDocument()
    })

    const createButton = screen.getByText('videos.courses.create')
    fireEvent.click(createButton)

    expect(screen.getByText('videos.courses.createTitle')).toBeInTheDocument()
  })

  it('should show name and description inputs in create modal', async () => {
    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('videos.courses.create')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByText('videos.courses.create'))

    expect(screen.getByText('videos.courses.nameLabel')).toBeInTheDocument()
    expect(screen.getByText('videos.courses.descriptionLabel')).toBeInTheDocument()
  })

  it('should call createVideoCourse on form submit', async () => {
    trpcApi.createCourse.mockResolvedValue({ id: 3 })

    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('videos.courses.create')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByText('videos.courses.create'))

    const nameInput = screen.getByRole('textbox', { name: 'videos.courses.nameLabel' })
    expect(nameInput).toHaveAccessibleDescription('videos.courses.nameHint {"max":255}')
    fireEvent.submit(nameInput.closest('form')!)
    expect(nameInput).toHaveAccessibleDescription(expect.stringContaining('videos.courses.nameRequired'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(nameInput).toHaveFocus()
    expect(trpcApi.createCourse).not.toHaveBeenCalled()
    fireEvent.change(nameInput, { target: { value: 'New Course' } })

    const createSubmitButton = screen.getByText('common.actions.create')
    fireEvent.click(createSubmitButton)

    await waitFor(() => {
      expect(trpcApi.createCourse).toHaveBeenCalledWith({
        name: 'New Course',
        description: '',
      })
    })
  })

  it('should close create modal on cancel', async () => {
    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('videos.courses.create')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByText('videos.courses.create'))
    expect(screen.getByText('videos.courses.createTitle')).toBeInTheDocument()

    fireEvent.click(screen.getByText('common.actions.cancel'))

    await waitFor(() => {
      expect(screen.queryByText('videos.courses.createTitle')).not.toBeInTheDocument()
    })
  })

  it('keeps owner ordering controls in optional details', async () => {
    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('Course 1')).toBeInTheDocument()
      expect(screen.getByText('Course 2')).toBeInTheDocument()
    })

    expect(screen.queryByText('videos.courses.reorder')).not.toBeInTheDocument()
    screen.getAllByText('videos.courses.orderOptions').forEach(summary => fireEvent.click(summary))
    expect(screen.getAllByRole('button', { name: 'videos.courses.dragHandle' })).toHaveLength(2)
    expect(screen.getByLabelText('videos.courses.moveUp {"name":"Course 1"}')).toHaveAccessibleDescription('videos.courses.orderFirst')
    expect(screen.getByLabelText('videos.courses.moveDown {"name":"Course 2"}')).toHaveAccessibleDescription('videos.courses.orderLast')
  })

  it('should save reordered course order immediately', async () => {
    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('Course 1')).toBeInTheDocument()
      expect(screen.getByText('Course 2')).toBeInTheDocument()
    })

    screen.getAllByText('videos.courses.orderOptions').forEach(summary => { if (!summary.closest('details')?.open) fireEvent.click(summary) })
    screen.getByLabelText('videos.courses.moveDown {"name":"Course 1"}').focus()
    fireEvent.click(screen.getByLabelText('videos.courses.moveDown {"name":"Course 1"}'))

    await waitFor(() => {
      expect(trpcApi.reorderCourses).toHaveBeenCalledWith({ courseIds: [2, 1] })
    })
    expect(screen.getByLabelText('videos.courses.moveDown {"name":"Course 1"}')).toHaveFocus()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('uses the server order after a successful save and subsequent refresh', async () => {
    trpcApi.listCourses.mockReset()
      .mockResolvedValueOnce(mockPaginatedGroups())
      .mockResolvedValueOnce(mockPaginatedGroups([mockCourses[1], mockCourses[0]]))
      .mockResolvedValue(mockPaginatedGroups())
    const { result } = renderHook(() => useQueryClient())
    render(<VideoCoursesPage />)
    await screen.findByText('Course 1')
    const names = () => screen.getAllByRole('link', { name: /^Course [12]/ })
      .map((link) => link.getAttribute('aria-label'))
    screen.getAllByText('videos.courses.orderOptions').forEach(summary => { if (!summary.closest('details')?.open) fireEvent.click(summary) })
    fireEvent.click(screen.getByLabelText('videos.courses.moveDown {"name":"Course 1"}'))
    await waitFor(() => expect(trpcApi.listCourses).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByLabelText('videos.courses.moveDown {"name":"Course 2"}')).toBeEnabled())
    expect(names()).toEqual(['Course 2', 'Course 1'])
    await act(() => result.current.invalidateQueries(trpc.courses.list.pathFilter()))
    await waitFor(() => expect(names()).toEqual(['Course 1', 'Course 2']))
  })

  it('restores the displayed order after a failed save without showing a list retry', async () => {
    let fail!: (error: Error) => void
    trpcApi.reorderCourses.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
    render(<VideoCoursesPage />)
    await screen.findByText('Course 1')
    screen.getAllByText('videos.courses.orderOptions').forEach(summary => { if (!summary.closest('details')?.open) fireEvent.click(summary) })
    fireEvent.click(screen.getByLabelText('videos.courses.moveDown {"name":"Course 1"}'))
    await waitFor(() => expect(trpcApi.reorderCourses).toHaveBeenCalled())
    expect(screen.getByLabelText('videos.courses.moveDown {"name":"Course 1"}')).toHaveAccessibleDescription('videos.courses.orderSaving')
    await act(async () => { fail(new Error('Reorder failed')) })
    expect(await screen.findByText('Reorder failed')).toBeInTheDocument()
    expect(screen.getByLabelText('videos.courses.moveUp {"name":"Course 1"}')).toHaveAccessibleDescription('videos.courses.orderFirst')
    const names = screen.getAllByRole('link', { name: /^Course [12]/ })
      .map((link) => link.getAttribute('aria-label'))
    expect(names).toEqual(['Course 1', 'Course 2'])
    expect(screen.queryByRole('button', { name: 'videos.courses.retryLoad' })).not.toBeInTheDocument()
    expect(trpcApi.listCourses).toHaveBeenCalledTimes(1)
  })

  it('separates joined courses and never includes them in owner reordering', async () => {
    trpcApi.listCourses.mockResolvedValue(
      mockPaginatedGroups([
        { ...mockCourses[0], access_role: 'owner' },
        { ...mockCourses[1], access_role: 'owner' },
        {
          id: 3,
          name: 'Teacher Course',
          description: 'Joined class',
          display_order: 0,
          created_at: '2024-01-03',
          video_count: 2,
          access_role: 'member',
        },
      ] as never),
    )

    render(<VideoCoursesPage />)

    expect(await screen.findByText('Teacher Course')).toBeInTheDocument()
    expect(screen.getByText('videos.courses.joinedTitle')).toBeInTheDocument()
    expect(screen.getByText('videos.courses.memberBadge')).toBeInTheDocument()
    screen.getAllByText('videos.courses.orderOptions').forEach(summary => fireEvent.click(summary))
    expect(screen.getAllByRole('button', { name: 'videos.courses.dragHandle' })).toHaveLength(2)

    screen.getAllByText('videos.courses.orderOptions').forEach(summary => { if (!summary.closest('details')?.open) fireEvent.click(summary) })
    fireEvent.click(screen.getByLabelText('videos.courses.moveDown {"name":"Course 1"}'))
    await waitFor(() => {
      expect(trpcApi.reorderCourses).toHaveBeenCalledWith({ courseIds: [2, 1] })
    })
  })


})

describe('VideoCoursesPage - Error Handling', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    globalThis.__setTrpcHandler('courses.list', input => trpcApi.listCourses(input))
    globalThis.__setTrpcHandler('courses.create', input => trpcApi.createCourse(input))
    globalThis.__setTrpcHandler('courses.reorder', input => trpcApi.reorderCourses(input))
  })

  it('retries an initial failure without claiming that the course list is empty', async () => {
    trpcApi.listCourses.mockRejectedValueOnce(new Error('Load failed')).mockResolvedValue(mockPaginatedGroups())

    render(<VideoCoursesPage />)

    await waitFor(() => {
      expect(screen.getByText('videos.courses.loadFailed')).toBeInTheDocument()
    })
    expect(screen.queryByText('videos.courses.empty')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'videos.courses.retryLoad' }))
    expect(await screen.findByText('Course 1')).toBeInTheDocument()
    expect(screen.queryByText('videos.courses.loadFailed')).not.toBeInTheDocument()
    expect(trpcApi.listCourses.mock.calls.map(([input]) => input.cursor)).toEqual([0, 0])
  })

  it('retries only the failed next page and keeps one request in flight', async () => {
    const firstPage = { ...mockPaginatedGroups(), meta: { total: 3, limit: 24, offset: 0 } }
    const lastPage = {
      data: [{ ...mockCourses[0], id: 3, name: 'Course 3' }],
      meta: { total: 3, limit: 24, offset: 2 },
    }
    let finishPage!: (page: typeof lastPage) => void
    trpcApi.listCourses.mockResolvedValueOnce(firstPage)
      .mockRejectedValueOnce(new Error('Next page failed'))
      .mockImplementationOnce(() => new Promise((resolve) => { finishPage = resolve }))
    render(<VideoCoursesPage />)
    expect(await screen.findByText('videos.courses.loadFailed')).toBeInTheDocument()
    expect(screen.getByText('Course 1')).toBeInTheDocument()
    expect(screen.getByText('Course 2')).toBeInTheDocument()
    const retry = screen.getByRole('button', { name: 'videos.courses.retryLoad' })
    retry.focus()
    fireEvent.click(retry)
    fireEvent.click(retry)
    await waitFor(() => expect(finishPage).toBeDefined())
    expect(retry).not.toBeDisabled()
    expect(retry).toHaveAttribute('aria-disabled', 'true')
    expect(retry).toHaveAccessibleDescription('common.labels.retryUnavailable')
    expect(retry).toHaveAttribute('aria-busy', 'true')
    expect(retry).toHaveFocus()
    expect(trpcApi.listCourses.mock.calls.map(([input]) => input.cursor)).toEqual([0, 2, 2])
    await act(async () => { finishPage(lastPage) })
    expect(await screen.findByText('Course 3')).toBeInTheDocument()
    expect(screen.getAllByText('Course 1')).toHaveLength(1)
    expect(screen.getAllByText('Course 2')).toHaveLength(1)
    expect(screen.queryByText('videos.courses.loadFailed')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'videos.courses.retryLoad' })).not.toBeInTheDocument()
    expect(trpcApi.listCourses).toHaveBeenCalledTimes(3)
    expect(screen.getByRole('region', { name: 'videos.courses.resultsLabel' })).toHaveFocus()
  })

  it('refreshes loaded pages after a background failure instead of appending a page', async () => {
    const firstPage = { ...mockPaginatedGroups(), meta: { total: 3, limit: 24, offset: 0 } }
    const lastPage = {
      data: [{ ...mockCourses[0], id: 3, name: 'Course 3' }],
      meta: { total: 3, limit: 24, offset: 2 },
    }
    trpcApi.listCourses.mockResolvedValueOnce(firstPage).mockResolvedValueOnce(lastPage)
      .mockRejectedValueOnce(new Error('Refresh failed'))
      .mockResolvedValueOnce({ ...firstPage, data: [{ ...mockCourses[0], name: 'Updated course' }, mockCourses[1]] })
      .mockResolvedValueOnce(lastPage)
    const { result } = renderHook(() => useQueryClient())
    render(<VideoCoursesPage />)
    expect(await screen.findByText('Course 3')).toBeInTheDocument()
    await act(() => result.current.invalidateQueries(trpc.courses.list.pathFilter()))
    expect(await screen.findByText('videos.courses.loadFailed')).toBeInTheDocument()
    expect(screen.getByText('Course 1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'videos.courses.retryLoad' }))
    expect(await screen.findByText('Updated course')).toBeInTheDocument()
    expect(screen.getByText('Course 3')).toBeInTheDocument()
    expect(screen.queryByText('Course 1')).not.toBeInTheDocument()
    expect(screen.queryByText('videos.courses.loadFailed')).not.toBeInTheDocument()
    expect(trpcApi.listCourses.mock.calls.map(([input]) => input.cursor)).toEqual([0, 2, 0, 0, 2])
  })
  it.each([
    { next: false, outside: false }, { next: true, outside: false },
    { next: false, outside: true }, { next: true, outside: true },
  ])('keeps retry focus on failure and outside input on recovery: %j', async ({ next, outside }) => {
    const firstPage = { ...mockPaginatedGroups(), meta: { total: 3, limit: 24, offset: 0 } }
    const lastPage = { data: [{ ...mockCourses[0], id: 3, name: 'Course 3' }], meta: { total: 3, limit: 24, offset: 2 } }
    let resolve!: (value: typeof lastPage) => void
    let reject!: (error: Error) => void
    const pending = new Promise<typeof lastPage>((done, fail) => { resolve = done; reject = fail })
    trpcApi.listCourses.mockReset()
    if (next) trpcApi.listCourses.mockResolvedValueOnce(firstPage)
    trpcApi.listCourses.mockRejectedValueOnce(new Error('private upstream detail'))
      .mockImplementationOnce(() => pending)
    render(<><input aria-label="Outside draft" defaultValue="Keep this draft" /><VideoCoursesPage /></>)
    await screen.findByText('videos.courses.loadFailed')
    expect(screen.queryByText('private upstream detail')).not.toBeInTheDocument()
    const firstCards = screen.queryAllByRole('link', { name: /^Course [12]$/ })
    const retry = screen.getByRole('button', { name: 'videos.courses.retryLoad' })
    retry.focus(); fireEvent.click(retry); fireEvent.click(retry)
    await waitFor(() => expect(trpcApi.listCourses).toHaveBeenCalledTimes(next ? 3 : 2))
    expect(retry).toHaveFocus()
    expect(retry).not.toBeDisabled()
    expect(retry).toHaveAttribute('aria-disabled', 'true')
    expect(retry).toHaveAccessibleDescription('common.labels.retryUnavailable')
    for (const card of firstCards) expect(card).toBeInTheDocument()
    expect(screen.queryByText('videos.courses.empty')).not.toBeInTheDocument()
    const input = screen.getByRole('textbox', { name: 'Outside draft' })
    if (outside) {
      input.focus()
      await act(async () => resolve(next ? lastPage : { data: mockCourses, meta: { total: 2, limit: 24, offset: 0 } }))
      await screen.findByText(next ? 'Course 3' : 'Course 1')
      expect(input).toHaveFocus()
      expect(input).toHaveValue('Keep this draft')
    } else {
      await act(async () => reject(new Error('private repeated failure')))
      await waitFor(() => expect(retry).toHaveTextContent('videos.courses.retryLoad'))
      expect(retry).toHaveFocus()
      expect(screen.queryByText('private repeated failure')).not.toBeInTheDocument()
    }
    for (const card of firstCards) expect(card).toBeInTheDocument()
    expect(trpcApi.listCourses.mock.calls.map(([value]) => value.cursor)).toEqual(next ? [0, 2, 2] : [0, 0])
  })

})

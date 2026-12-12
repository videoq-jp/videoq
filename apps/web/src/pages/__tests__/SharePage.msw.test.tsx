/**
 * Trial of msw/node for a page test (#2038). The tRPC client sends real HTTP
 * requests; the Storybook handler builder and fixtures answer them, so this
 * page is exercised with the same data and error envelopes as its stories.
 */
import { setupServer } from 'msw/node'
import { render, screen } from '@testing-library/react'
import { course, courseVideos } from '@fixtures/detail'
import { failure, success, trpcHandler, trpcQuery } from '../../../.storybook/mocks/trpcHttp'
import { useNetworkTrpcTransport } from '@test/trpc'
import { API_URL } from '@/lib/apiConfig'
import SharePage from '../SharePage'

vi.mock('react-router', async () => ({
  ...await vi.importActual('react-router'),
  useParams: () => ({ token: 'linear-algebra' }),
}))

vi.mock('@/components/chat/ChatPanel', () => ({ ChatPanel: () => <div data-testid="chat-panel" /> }))

const server = setupServer()
const sharedCourse = { ...course, videos: courseVideos }

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => useNetworkTrpcTransport())
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

it('renders the shared course returned over HTTP', async () => {
  const requested: unknown[] = []
  server.use(trpcHandler([trpcQuery('courses.shared', (input) => {
    requested.push(input)
    return success(sharedCourse)
  })], API_URL))

  render(<SharePage />)

  expect(await screen.findByRole('heading', { level: 1, name: course.name })).toBeInTheDocument()
  expect(screen.getAllByText(courseVideos[1].title).length).toBeGreaterThan(0)
  expect(requested).toEqual([{ slug: 'linear-algebra' }])
})

it('shows the not-found state for a tRPC 404 response', async () => {
  server.use(trpcHandler([trpcQuery('courses.shared', failure('Not found', 404))], API_URL))

  render(<SharePage />)

  expect(await screen.findByText('common.messages.shareLoadFailed')).toBeInTheDocument()
})

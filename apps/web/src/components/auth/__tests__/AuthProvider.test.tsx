import { act, render, screen, waitFor } from '@testing-library/react'
import { useEffect, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/api'
import { useI18nNavigate } from '@/lib/i18n'
import { TRPC_UNAUTHORIZED_EVENT } from '@/lib/trpc'
import { AuthProvider as SessionAuthProvider } from '@/components/auth/AuthProvider'
import { useAuthSession } from '@/lib/authSession'
import * as authSession from '@/lib/authSession'
import { useAuth } from '@/hooks/useAuth'

const cachedProfileKey = ['test', 'account.me'] as const

function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  return <SessionAuthProvider initialQueryClient={queryClient}>{children}</SessionAuthProvider>
}

vi.mock('@/lib/api', () => ({
  apiClient: {
    setUnauthorizedHandler: vi.fn(),
    logout: vi.fn(() => Promise.resolve()),
  },
}))

function latestUnauthorizedHandler(): (() => void | Promise<void>) {
  const calls = (apiClient.setUnauthorizedHandler as ReturnType<typeof vi.fn>).mock.calls
  for (let i = calls.length - 1; i >= 0; i -= 1) {
    const candidate = calls[i][0]
    if (typeof candidate === 'function') {
      return candidate
    }
  }
  throw new Error('Unauthorized handler was not registered')
}

describe('AuthProvider', () => {
  let queryClient: QueryClient | null = null

  function QueryClientProbe({ onClient }: { onClient: (client: QueryClient) => void }) {
    const client = useQueryClient()
    useEffect(() => {
      onClient(client)
    }, [client, onClient])
    return null
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAuthSession().refetch).mockReset().mockResolvedValue(undefined)
    queryClient = null
    ;(globalThis as any).__setMockPathname?.('/videos')
    window.history.pushState({}, '', '/videos')
  })

  afterEach(() => vi.restoreAllMocks())

  it('redirects once when several profile consumers mount without a session', () => {
    globalThis.__setMockAuthSession(null)
    function ProfileConsumer() {
      useAuth()
      return null
    }
    render(<AuthProvider><ProfileConsumer /><ProfileConsumer /></AuthProvider>)

    expect(useI18nNavigate()).toHaveBeenCalledExactlyOnceWith('/login')
  })

  it('waits through a session outage and redirects after an anonymous response', async () => {
    const state = useAuthSession()
    const session = vi.spyOn(authSession, 'useAuthSession').mockReturnValue({
      ...state, data: null, isPending: false,
      error: { status: 503, statusText: 'Service Unavailable', message: 'Temporary failure', name: 'BetterFetchError', error: null },
    })
    const { rerender } = render(<AuthProvider><span>Current page</span></AuthProvider>)
    expect(useI18nNavigate()).not.toHaveBeenCalled()

    session.mockReturnValue({ ...state, data: null, isPending: false, error: null })
    rerender(<AuthProvider><span>Current page</span></AuthProvider>)
    await waitFor(() => expect(useI18nNavigate()).toHaveBeenCalledExactlyOnceWith('/login'))
  })

  it('clears cached auth state and redirects after revalidation confirms session expiry', async () => {
    const { rerender } = render(
      <AuthProvider>
        <QueryClientProbe onClient={(client) => { queryClient = client }} />
      </AuthProvider>,
    )

    expect(apiClient.setUnauthorizedHandler).toHaveBeenCalledWith(expect.any(Function))
    expect(queryClient).not.toBeNull()
    queryClient!.setQueryData(cachedProfileKey, { id: 1, username: 'testuser' })
    vi.mocked(useAuthSession().refetch).mockImplementationOnce(async () => {
      globalThis.__setMockAuthSession(null)
      rerender(<AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>)
    })

    await act(async () => {
      await latestUnauthorizedHandler()()
    })

    expect(queryClient!.getQueryData(cachedProfileKey)).toBeUndefined()
    expect(useI18nNavigate()).toHaveBeenCalledWith('/login')
  })

  it('clears cached auth state without redirecting from public routes', async () => {
    ;(globalThis as any).__setMockPathname?.('/login')
    window.history.pushState({}, '', '/login')

    const { rerender } = render(
      <AuthProvider>
        <QueryClientProbe onClient={(client) => { queryClient = client }} />
      </AuthProvider>,
    )

    queryClient!.setQueryData(cachedProfileKey, { id: 1, username: 'testuser' })
    vi.mocked(useAuthSession().refetch).mockImplementationOnce(async () => {
      globalThis.__setMockAuthSession(null)
      rerender(<AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>)
    })

    await act(async () => {
      await latestUnauthorizedHandler()()
    })

    expect(queryClient!.getQueryData(cachedProfileKey)).toBeUndefined()
    expect(useI18nNavigate()).not.toHaveBeenCalled()
  })

  it('revalidates and redirects when a tRPC 401 confirms an expired session', async () => {
    const { rerender } = render(
      <AuthProvider>
        <QueryClientProbe onClient={(client) => { queryClient = client }} />
      </AuthProvider>,
    )
    queryClient!.setQueryData(cachedProfileKey, { id: 1, username: 'testuser' })
    vi.mocked(useAuthSession().refetch).mockImplementationOnce(async () => {
      globalThis.__setMockAuthSession(null)
      rerender(<AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>)
    })

    await act(async () => {
      window.dispatchEvent(new Event(TRPC_UNAUTHORIZED_EVENT))
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(useAuthSession().refetch).toHaveBeenCalledTimes(1)
    expect(apiClient.logout).not.toHaveBeenCalled()
    expect(queryClient!.getQueryData(cachedProfileKey)).toBeUndefined()
    expect(useI18nNavigate()).toHaveBeenCalledWith('/login')
  })

  it('revalidates the current session for a late 401 without signing it out', async () => {
    globalThis.__setMockAuthSession({ user: { id: 'new-user' } })
    render(<AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>)
    queryClient!.setQueryData(cachedProfileKey, { id: 'new-user', username: 'current-user' })

    await act(async () => {
      window.dispatchEvent(new Event(TRPC_UNAUTHORIZED_EVENT))
    })

    expect(useAuthSession().refetch).toHaveBeenCalledTimes(1)
    expect(apiClient.logout).not.toHaveBeenCalled()
    expect(queryClient!.getQueryData(cachedProfileKey)).toEqual({ id: 'new-user', username: 'current-user' })
    expect(useI18nNavigate()).not.toHaveBeenCalled()
  })

  it('coalesces concurrent unauthorized responses into one session revalidation', async () => {
    let finish!: () => void
    vi.mocked(useAuthSession().refetch).mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve }))
    render(<AuthProvider><span>Signed in</span></AuthProvider>)

    await act(async () => {
      window.dispatchEvent(new Event(TRPC_UNAUTHORIZED_EVENT))
      window.dispatchEvent(new Event(TRPC_UNAUTHORIZED_EVENT))
      void latestUnauthorizedHandler()()
    })
    expect(useAuthSession().refetch).toHaveBeenCalledTimes(1)
    await act(async () => { finish() })
    expect(apiClient.logout).not.toHaveBeenCalled()
  })

  it('keeps the session and cache when revalidation fails temporarily', async () => {
    vi.mocked(useAuthSession().refetch).mockRejectedValueOnce(new TypeError('Network error'))
    render(<AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>)
    queryClient!.setQueryData(['private-videos'], ['current-user-video'])

    await act(async () => { await latestUnauthorizedHandler()() })

    expect(queryClient!.getQueryData(['private-videos'])).toEqual(['current-user-video'])
    expect(useI18nNavigate()).not.toHaveBeenCalled()
    expect(apiClient.logout).not.toHaveBeenCalled()
  })

  it('unregisters the unauthorized handler on unmount', () => {
    const { unmount } = render(
      <AuthProvider>
        <QueryClientProbe onClient={(client) => { queryClient = client }} />
      </AuthProvider>,
    )

    unmount()

    expect(apiClient.setUnauthorizedHandler).toHaveBeenLastCalledWith(undefined)
  })

  it.each([null, { user: { id: 'another-user' } }])(
    'clears private data when a session changes without a local logout: %j',
    async (nextSession) => {
      const content = <AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>
      const { rerender } = render(content)
      queryClient!.setQueryData(cachedProfileKey, { id: '1', username: 'previous-user' })
      queryClient!.setQueryData(['private-videos'], ['previous-user-video'])

      globalThis.__setMockAuthSession(nextSession)
      rerender(<AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>)

      await waitFor(() => {
        expect(queryClient!.getQueryData(cachedProfileKey)).toBeUndefined()
        expect(queryClient!.getQueryData(['private-videos'])).toBeUndefined()
      })
      expect(apiClient.logout).not.toHaveBeenCalled()
    },
  )

  it('never renders the previous account data under a new session and reloads mounted queries', async () => {
    const observed: Array<{ userId: string | undefined; data: string | undefined }> = []
    function PrivateData() {
      const userId = useAuthSession().data?.user.id
      const query = useQuery({
        queryKey: ['private-videos'],
        queryFn: async () => `${userId}-video`,
        staleTime: Infinity,
      })
      observed.push({ userId, data: query.data })
      return <p>{query.data}</p>
    }
    const { rerender } = render(<AuthProvider><PrivateData /></AuthProvider>)
    await screen.findByText('1-video')

    globalThis.__setMockAuthSession({ user: { id: '2' } })
    rerender(<AuthProvider><PrivateData /></AuthProvider>)

    await screen.findByText('2-video')
    expect(observed).not.toContainEqual({ userId: '2', data: '1-video' })
  })

  it('keeps the cache when the same user refreshes their session', () => {
    const { rerender } = render(<AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>)
    queryClient!.setQueryData(['private-videos'], ['current-user-video'])

    globalThis.__setMockAuthSession({ user: { id: '1', name: 'updated-name' } })
    rerender(<AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>)

    expect(queryClient!.getQueryData(['private-videos'])).toEqual(['current-user-video'])
  })

  it('isolates late responses and mutation cache writes from the previous account', async () => {
    const { rerender } = render(<AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>)
    const previousClient = queryClient!
    let resolveRequest!: (value: string) => void
    const pendingRequest = previousClient.fetchQuery({
      queryKey: ['private-videos'],
      queryFn: () => new Promise<string>((resolve) => { resolveRequest = resolve }),
    }).catch(() => undefined)

    globalThis.__setMockAuthSession({ user: { id: '2' } })
    rerender(<AuthProvider><QueryClientProbe onClient={(client) => { queryClient = client }} /></AuthProvider>)
    await waitFor(() => expect(queryClient).not.toBe(previousClient))

    await act(async () => {
      resolveRequest('previous-user-video')
      await pendingRequest
      // A request that already reached the server cannot be cancelled reliably;
      // its mutation callback may still update the client captured by its hook.
      previousClient.setQueryData(['private-videos'], ['late-private-video'])
    })

    expect(queryClient!.getQueryData(['private-videos'])).toBeUndefined()
  })
})

import { userFixture } from '@test/fixtures'
import { trpcMock } from '@test/trpc'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useAuth } from '@/hooks/useAuth'
import { useI18nNavigate } from '@/lib/i18n'
import * as authSession from '@/lib/authSession'

const getAccount = trpcMock('account.me')

/** The retry action of an unavailable auth state; fails the test for any other state. */
function retryOf(auth: ReturnType<typeof useAuth>) {
  if (auth.status !== 'unavailable') throw new Error(`Expected unavailable auth, got ${auth.status}`)
  return auth.retry
}

describe('useAuth profile reads', () => {
  afterEach(() => vi.restoreAllMocks())
  beforeEach(() => {
    vi.clearAllMocks()
    getAccount.mockReset()
    globalThis.__setTrpcHandler('account.me', getAccount)
    globalThis.__setMockPathname('/videos')
    globalThis.__setMockAuthSession({
      user: { id: '1', name: 'testuser', email: 'test@example.com' },
    })
  })

  it('waits for the profile on protected routes', async () => {
    let complete!: (user: ReturnType<typeof userFixture>) => void
    getAccount.mockReturnValue(new Promise(resolve => { complete = resolve }))
    const { result } = renderHook(() => useAuth())
    expect(result.current).toEqual({ status: 'loading' })

    const user = userFixture()
    await waitFor(() => expect(getAccount).toHaveBeenCalledTimes(1))
    complete(user)
    await waitFor(() => expect(result.current).toEqual({ status: 'authenticated', user }))
  })

  it.each(['/', '/login', '/terms', '/pricing', '/share/abc'])(
    'does not fetch a profile on public route %s', pathname => {
      globalThis.__setMockPathname(pathname)
      const { result } = renderHook(() => useAuth())
      expect(result.current).toEqual({ status: 'anonymous' })
      expect(getAccount).not.toHaveBeenCalled()
    },
  )

  it('does not fetch a profile without a session', () => {
    globalThis.__setMockAuthSession(null)
    const { result } = renderHook(() => useAuth())
    expect(result.current).toEqual({ status: 'anonymous' })
    expect(getAccount).not.toHaveBeenCalled()
  })

  it('waits for the session before requesting the profile', async () => {
    const state = authSession.useAuthSession()
    const session = vi.spyOn(authSession, 'useAuthSession').mockReturnValue({ ...state, isPending: true })
    const user = userFixture()
    getAccount.mockResolvedValue(user)
    const { result, rerender } = renderHook(() => useAuth())
    expect(result.current.status).toBe('loading')
    expect(getAccount).not.toHaveBeenCalled()

    session.mockReturnValue({ ...state, isPending: false })
    rerender()
    await waitFor(() => expect(result.current).toEqual({ status: 'authenticated', user }))
  })

  it('reports a profile request failure as unavailable, not signed out, and can retry', async () => {
    getAccount.mockRejectedValueOnce(new Error('temporary database failure'))
    const { result } = renderHook(() => useAuth())
    await waitFor(() => expect(result.current.status).toBe('unavailable'))
    expect(useI18nNavigate()).not.toHaveBeenCalled()

    const user = userFixture()
    getAccount.mockResolvedValueOnce(user)
    const retry = retryOf(result.current)
    act(() => retry())
    await waitFor(() => expect(result.current).toEqual({ status: 'authenticated', user }))
  })

  it('reports a session outage as unavailable', () => {
    const state = authSession.useAuthSession()
    const refetch = vi.fn()
    vi.spyOn(authSession, 'useAuthSession').mockReturnValue({
      ...state, data: null, error: { status: 503, statusText: 'Service Unavailable' }, refetch,
    } as unknown as ReturnType<typeof authSession.useAuthSession>)
    const { result } = renderHook(() => useAuth())
    expect(result.current.status).toBe('unavailable')
    retryOf(result.current)()
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it.each([401, 403])('treats a %s session response as signed out', status => {
    const state = authSession.useAuthSession()
    vi.spyOn(authSession, 'useAuthSession').mockReturnValue({
      ...state, data: null, error: { status, statusText: '' },
    } as unknown as ReturnType<typeof authSession.useAuthSession>)
    const { result } = renderHook(() => useAuth())
    expect(result.current).toEqual({ status: 'anonymous' })
  })
})

import { afterEach, beforeEach, expect, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import * as matchers from '@testing-library/jest-dom/matchers'
import React from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createAppQueryClient } from './src/lib/queryClient'
import { FeedbackProvider } from './src/components/common/FeedbackProvider'
import { clearTrpcHandlers, setTrpcHandler, trpcTestFetch } from './test/trpc'

// Register on this workspace's Vitest; a hoisted jest-dom can resolve the API's Vitest 4.
expect.extend(matchers)

type MockAuthUser = { id: string; name?: string; email?: string; emailVerified?: boolean };
type MockAuthSession = { user: MockAuthUser } | null;

// Share defaults and cache between tRPC options and React, with a fresh client per test.
let testQueryClient = createAppQueryClient();

vi.mock('@/lib/trpc', async () => {
  const actual = await vi.importActual<typeof import('./src/lib/trpc')>('@/lib/trpc')
  const { createTRPCOptionsProxy } = await import('@trpc/tanstack-react-query')
  const client = actual.createAppTrpcClient({ fetchFn: trpcTestFetch })
  return {
    ...actual,
    appTrpcClient: client,
    trpc: createTRPCOptionsProxy({
      client,
      queryClient: () => testQueryClient,
    }),
  }
})

/** Mutable BA session for tests — gate auth UI without hitting /api/auth/get-session. */
const authSessionState = vi.hoisted((): { data: MockAuthSession; isPending: boolean; refetch: () => Promise<void> } => ({
  data: { user: { id: '1', name: 'testuser', email: 'test@example.com' } },
  isPending: false,
  refetch: vi.fn(async () => {}),
}));

vi.mock('@/lib/authSession', () => ({
  useAuthSession: () => ({
    data: authSessionState.data,
    isPending: authSessionState.isPending,
    isRefetching: false,
    error: null,
    refetch: authSessionState.refetch,
  }),
}));

vi.mock('@testing-library/react', async () => {
  const actual = await vi.importActual<typeof import('@testing-library/react')>('@testing-library/react')

  const createWrapper = (UserWrapper?: React.JSXElementConstructor<{ children: React.ReactNode }>) => {
    const TestQueryWrapper = ({ children, ...props }: { children?: React.ReactNode } & Record<string, unknown>) => {
      const [queryClient] = React.useState(() => testQueryClient)
      const content = React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(FeedbackProvider, null, children),
      )
      if (!UserWrapper) {
        return content
      }
      return React.createElement(UserWrapper, { ...props, children: content })
    }

    return TestQueryWrapper
  }

  const render = ((ui: React.ReactNode, options?: Parameters<typeof actual.render>[1]) => {
    const wrapper = createWrapper(options?.wrapper)
    return actual.render(ui, { ...options, wrapper })
  }) as typeof actual.render

  const renderHook = ((callback: (props: unknown) => unknown, options?: Parameters<typeof actual.renderHook>[1]) => {
    const wrapper = createWrapper(options?.wrapper)
    return actual.renderHook(callback, { ...options, wrapper })
  }) as typeof actual.renderHook

  return {
    ...actual,
    render,
    renderHook,
  }
})

declare global {
  var __setMockAuthSession: (data: MockAuthSession, isPending?: boolean) => void
  var __setMockPathname: (pathname: string) => void
  var __setMockSearchParams: (search: string) => void
  var __getMockSetSearchParams: () => typeof mockSetSearchParams
  var __setMockLanguage: (language: 'en' | 'ja') => void
  /** Procedure name, input and output are checked against AppRouter. */
  var __setTrpcHandler: typeof setTrpcHandler
  var __clearTrpcHandlers: typeof clearTrpcHandlers
}

globalThis.__setMockAuthSession = (data, isPending = false) => {
  authSessionState.data = data
  authSessionState.isPending = isPending
}
globalThis.__setTrpcHandler = setTrpcHandler
globalThis.__clearTrpcHandlers = clearTrpcHandlers

// An unexpected console.error (React act/DOM nesting warnings, unhandled logs)
// fails the test. Tests that expect one replace this with
// vi.spyOn(console, 'error').mockImplementation(() => {}).
let unexpectedConsoleErrors: unknown[][] = []
const originalConsoleError = console.error
beforeEach(() => {
  unexpectedConsoleErrors = []
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    unexpectedConsoleErrors.push(args)
    originalConsoleError(...args)
  })
})
afterEach(() => {
  const errors = unexpectedConsoleErrors
  unexpectedConsoleErrors = []
  if (errors.length > 0) {
    const first = errors[0].map((arg) => (arg instanceof Error ? arg.stack ?? arg.message : String(arg))).join(' ')
    throw new Error(`Unexpected console.error (${errors.length} call(s)). Suppress intentional logs in the test.\n${first}`)
  }
})

beforeEach(() => {
  testQueryClient = createAppQueryClient()
  clearTrpcHandlers()
  authSessionState.data = { user: { id: '1', name: 'testuser', email: 'test@example.com' } }
  authSessionState.isPending = false
})

class MockIntersectionObserver implements IntersectionObserver {
  readonly root = null
  readonly rootMargin = '0px'
  readonly scrollMargin = '0px'
  readonly thresholds = [0]
  private readonly callback: IntersectionObserverCallback

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
  }

  disconnect(): void {}
  observe(target: Element): void {
    this.callback(
      [{ isIntersecting: true, target } as IntersectionObserverEntry],
      this,
    )
  }
  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
  unobserve(): void {}
}

Object.defineProperty(globalThis, 'IntersectionObserver', {
  writable: true,
  configurable: true,
  value: MockIntersectionObserver,
})

// jsdom does not implement HTMLDialogElement.showModal/close.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
}

// Cleanup after each test
afterEach(() => {
  cleanup()
  testQueryClient.clear()
  mockLocation.search = ''
  mockSetSearchParams.mockClear()
})

// Mock React Router
const mockNavigate = vi.fn()
const mockSetSearchParams = vi.fn((nextInit: URLSearchParams | string, _options?: { replace?: boolean }) => {
  const next = nextInit instanceof URLSearchParams
    ? nextInit
    : new URLSearchParams(nextInit)
  const nextSearch = next.toString()
  mockLocation.search = nextSearch ? `?${nextSearch}` : ''
})
const mockLocation: {
  pathname: string
  search: string
  hash: string
  state: unknown
  key: string
} = { pathname: '/', search: '', hash: '', state: null, key: 'default' }
let mockLanguage: 'en' | 'ja' = 'en'

// Allow tests to control the (de-localized) pathname returned by useLocation/useI18nLocation
globalThis.__setMockPathname = (pathname: string) => {
  mockLocation.pathname = pathname
}
globalThis.__setMockSearchParams = (search: string) => {
  const normalizedSearch = search.startsWith('?') ? search.slice(1) : search
  mockLocation.search = normalizedSearch ? `?${normalizedSearch}` : ''
}
globalThis.__getMockSetSearchParams = () => mockSetSearchParams
globalThis.__setMockLanguage = (language: 'en' | 'ja') => {
  mockLanguage = language
}

// Router-only Link props are not valid <a> attributes.
const routerOnlyLinkProps = new Set(['reloadDocument', 'replace', 'state', 'preventScrollReset', 'relative', 'viewTransition', 'discover', 'prefetch'])
function anchorProps(props: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(props).filter(([key]) => !routerOnlyLinkProps.has(key)))
}

vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router')
  type MockLinkProps = {
    children?: React.ReactNode
    to?: unknown
  } & Record<string, unknown>
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => mockLocation,
    useSearchParams: () => [new URLSearchParams(mockLocation.search), mockSetSearchParams],
    Link: ({ children, to, ...props }: MockLinkProps) =>
      React.createElement('a', { href: typeof to === 'string' ? to : '', ...anchorProps(props) }, children),
  }
})

// Mock react-i18next
vi.mock('react-i18next', () => ({
  initReactI18next: {
    type: '3rdParty',
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string, optionsOrDefault?: string | Record<string, unknown>) => {
      if (typeof optionsOrDefault === 'string') {
        return key
      }
      if (optionsOrDefault && typeof optionsOrDefault === 'object') {
        if ('returnObjects' in optionsOrDefault && key.endsWith('.bullets')) {
          return [`${key}.0`, `${key}.1`]
        }
        const rest = Object.fromEntries(
          Object.entries(optionsOrDefault).filter(([k]) => k !== 'defaultValue')
        )
        if (Object.keys(rest).length > 0) {
          return `${key} ${JSON.stringify(rest)}`
        }
        return key
      }
      return key
    },
    i18n: {
      language: mockLanguage,
      changeLanguage: vi.fn(),
    },
  }),
  Trans: ({ children }: { children?: React.ReactNode }) => children,
  I18nextProvider: ({ children }: { children?: React.ReactNode }) => children,
}))

// Mock i18n routing helpers
vi.mock('@/lib/i18n', () => ({
  useI18nNavigate: () => mockNavigate,
  useI18nLocation: () => mockLocation,
  removeLocalePrefix: (pathname: string) => pathname,
  addLocalePrefix: (pathname: string) => pathname,
  useLocale: () => mockLanguage,
  setPreferredLocale: vi.fn(),
  Link: ({ children, to, href, ...props }: { children?: React.ReactNode; to?: unknown; href?: string } & Record<string, unknown>) =>
    React.createElement('a', { href: href || (typeof to === 'string' ? to : ''), ...anchorProps(props) }, children),
}))

// Mock the API client
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return {
  ...actual,
  apiClient: {
    login: vi.fn(() => Promise.resolve()),
    confirmPasswordReset: vi.fn(() => Promise.resolve()),
    requestMagicLink: vi.fn(() => Promise.resolve()),
    loginWithGoogle: vi.fn(() => Promise.resolve()),
    requestEmailChange: vi.fn(() => Promise.resolve()),
    updateUsername: vi.fn(() => Promise.resolve()),
    confirmEmailChange: vi.fn(() => Promise.resolve()),
    createIntegrationApiKey: vi.fn(),
    revokeIntegrationApiKey: vi.fn(() => Promise.resolve()),
    revokeAuthorizedOAuthToken: vi.fn(() => Promise.resolve()),
    chatStream: vi.fn(async function* () {}),
    exportChatHistoryCsv: vi.fn(() => Promise.resolve()),
    uploadToPresignedUrl: vi.fn(() => Promise.resolve()),
    uploadVideo: vi.fn(() => Promise.resolve()),
    getVideoUrl: vi.fn(actual.apiClient.getVideoUrl.bind(actual.apiClient)),
    getSharedVideoUrl: vi.fn(actual.apiClient.getSharedVideoUrl.bind(actual.apiClient)),
    logout: vi.fn(() => Promise.resolve()),
    setUnauthorizedHandler: vi.fn(),
  },
}});

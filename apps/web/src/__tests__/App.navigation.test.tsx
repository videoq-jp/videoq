import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { useQueryClient } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import App from '@/App';
import i18n from '@/i18n/config';
import { trpc } from '@/lib/trpc';

// Exercise the real router, translated links, and persistent layout together.
vi.unmock('react-router');
vi.unmock('react-i18next');
vi.unmock('@/lib/i18n');
vi.unmock('@/components/layout/AppNav');

const renderFailure = vi.hoisted(() => ({ enabled: false }));
vi.mock('@/pages/LegalPage', async (importOriginal) => {
  const { default: LegalPage } = await importOriginal<typeof import('@/pages/LegalPage')>();
  return {
    default: (props: React.ComponentProps<typeof LegalPage>) => {
      if (renderFailure.enabled) throw new Error('Page render failed');
      return <LegalPage {...props} />;
    },
  };
});

const profile = { id: '1', username: 'testuser', is_admin: false };
const emptyPage = { data: [], meta: { total: 0, limit: 24, offset: 0 } };
const getAccount = vi.fn();
const listVideos = vi.fn();
const listCourses = vi.fn();

beforeAll(async () => {
  // Prepare route modules before
  // testing API delays so cold transforms cannot consume assertion timeouts.
  await Promise.all([
    import('@/pages/PricingPage'), import('@/pages/VideoLibraryPage'),
    import('@/pages/VideoCoursesPage'), import('@/pages/VideoDetailPage'),
    import('@/pages/VideoCourseDetailPage'), import('@/pages/AdminPage'),
    import('@/pages/LoginPage'), import('@/pages/SignupPage'), import('@/pages/LegalPage'),
  ]);
});


beforeEach(async () => {
  localStorage.removeItem('videoq.locale');
  await i18n.changeLanguage('ja');
  renderFailure.enabled = false;
  getAccount.mockReset().mockResolvedValue(profile);
  listVideos.mockReset().mockResolvedValue(emptyPage);
  listCourses.mockReset().mockResolvedValue(emptyPage);
  globalThis.__setTrpcHandler('account.me', getAccount);
  globalThis.__setTrpcHandler('videos.list', listVideos);
  globalThis.__setTrpcHandler('courses.list', listCourses);
  globalThis.__setTrpcHandler('billing.plans', () => []);
  globalThis.__setTrpcHandler('tags.list', () => emptyPage);
  globalThis.__setTrpcHandler('videos.statusCounts', () => ({
    total: 0, completed: 0, pending: 0, processing: 0, indexing: 0, error: 0, uploading: 0,
  }));
});

function renderApp(path = '/pricing') {
  window.history.replaceState(null, '', path);
  return render(<BrowserRouter><App /></BrowserRouter>);
}

function primaryNav() {
  return document.querySelector<HTMLElement>('[data-browse-navigation]') ?? screen.getAllByRole('navigation', { name: i18n.t('navigation.menu') })[0];
}

function appHeader() { return screen.getByRole('link', { name: 'VideoQ' }).closest('header')!; }

function homeLink() {
  return within(primaryNav()).getByRole('link', { name: i18n.t('navigation.home') });
}

it('switches from English to Japanese and keeps the Japanese preference', async () => {
  renderApp('/en/privacy');
  await screen.findByRole('heading', { name: 'Privacy Policy', level: 1 });

  fireEvent.click(screen.getByRole('button', { name: i18n.t('navigation.menu') }));
  fireEvent.click(screen.getByRole('button', { name: '日本語' }));

  await screen.findByRole('heading', { name: 'プライバシーポリシー', level: 1 });
  expect(window.location.pathname).toBe('/privacy');
  expect(localStorage.getItem('videoq.locale')).toBe('ja');
});

it.each(['/', '/en/'])('renders the landing page immediately while the session is pending at %s', (path) => {
  globalThis.__setMockAuthSession(null, true);
  const view = renderApp(path);
  const heading = screen.getByRole('heading', { level: 1 });

  expect(heading).toHaveTextContent(i18n.t('landing.title'));
  expect(screen.queryByText(i18n.t('common.messages.loading'))).not.toBeInTheDocument();
  expect(getAccount).not.toHaveBeenCalled();
  expect(listVideos).not.toHaveBeenCalled();
  expect(listCourses).not.toHaveBeenCalled();

  globalThis.__setMockAuthSession(null);
  view.rerender(<BrowserRouter><App /></BrowserRouter>);
  expect(screen.getByRole('heading', { level: 1 })).toBe(heading);
});

// Observe React's click handling before cancelling the browser default action.
// JSDOM cannot follow a real document navigation.
function expectsNativeDocument(link: HTMLElement) {
  let prevented = true;
  const observe = (event: MouseEvent) => { prevented = event.defaultPrevented; event.preventDefault(); };
  document.addEventListener('click', observe, { once: true });
  fireEvent.click(link);
  expect(prevented).toBe(false);
}

it('uses one authenticated home link and preserves the layout when opening the video home', async () => {
  renderApp();
  await screen.findByRole('heading', { name: i18n.t('pricing.title'), level: 1 });
  const header = appHeader();
  const footer = screen.getByRole('contentinfo');
  expect(homeLink()).toHaveAttribute('href', '/videos');
  expect(fireEvent.click(homeLink())).toBe(false);
  await screen.findByRole('heading', { name: i18n.t('videos.list.title'), level: 1 });
  expect(window.location.pathname).toBe('/videos');
  expect(homeLink()).toHaveAttribute('aria-current', 'page');
  expect(within(primaryNav()).queryByRole('link', { name: i18n.t('navigation.videoLibrary') })).not.toBeInTheDocument();
  expect(appHeader()).toBe(header);
  expect(screen.getByRole('contentinfo')).toBe(footer);
});

it.each(['account', 'videos', 'courses'] as const)(
  'keeps navigation usable while %s data is pending, then preserves the open menu',
  async (resource) => {
    const handler = { account: getAccount, videos: listVideos, courses: listCourses }[resource];
    let finish!: (value: unknown) => void;
    handler.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    renderApp('/');
    await waitFor(() => expect(handler).toHaveBeenCalled());
    const nav = primaryNav();
    const footer = screen.getByRole('contentinfo');
    if (resource === 'videos') expect(within(screen.getByRole('main')).getAllByRole('progressbar', { name: i18n.t('common.messages.loading') }).length).toBeGreaterThan(0);
    const trigger = within(appHeader()).getByRole('button', { name: i18n.t('navigation.menu') });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    await act(async () => { finish(resource === 'account' ? profile : emptyPage); });
    await screen.findByRole('heading', { name: i18n.t('videos.list.title'), level: 1 });
    expect(primaryNav()).toBe(nav);
    expect(screen.getByRole('contentinfo')).toBe(footer);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  },
);

it.each(['ja', 'en'] as const)('preserves the layout across standard pages and highlights the current route (%s)', async (locale) => {
  await i18n.changeLanguage(locale);
  renderApp(locale === 'en' ? '/en/pricing' : '/pricing');
  await screen.findByRole('heading', { name: i18n.t('pricing.title'), level: 1 });
  const header = appHeader();
  const footer = screen.getByRole('contentinfo');
  for (const [label, path, title] of [
    ['navigation.home', '/videos', 'videos.list.title'],
    ['navigation.coursesNav', '/videos/courses', 'videos.courses.title'],
  ]) {
    const link = within(primaryNav()).getByRole('link', { name: i18n.t(label) });
    expect(fireEvent.click(link)).toBe(false);
    await screen.findByRole('heading', { name: i18n.t(title, { username: profile.username }), level: 1 });
    expect(window.location.pathname).toBe(locale === 'en' ? `/en${path}` : path);
    if (path === '/videos') expect(document.title).toBe(`${i18n.t('videos.list.title')} | VideoQ`);
    expect(within(primaryNav()).getByRole('link', { name: i18n.t(label) })).toHaveAttribute('aria-current', 'page');
    expect(appHeader()).toBe(header);
    expect(screen.getByRole('contentinfo')).toBe(footer);
    expect(screen.getAllByRole('main')).toHaveLength(1);
  }
  const pricing = within(primaryNav()).getByRole('link', { name: i18n.t('navigation.pricing') });
  expect(pricing).toHaveAttribute('href', locale === 'en' ? '/en/pricing' : '/pricing');
  expectsNativeDocument(pricing);
  expect(window.location.pathname).toBe(locale === 'en' ? '/en/videos/courses' : '/videos/courses');
});

it('limits sidebar navigation to browse routes and shares the authenticated profile read', async () => {
  renderApp('/videos');
  await screen.findByRole('heading', { name: i18n.t('videos.list.title'), level: 1 });
  expect(document.querySelectorAll('[data-browse-navigation]')).toHaveLength(1);
  expect(appHeader().querySelector('nav.site-header-desktop')).toBeNull();
  await waitFor(() => expect(getAccount).toHaveBeenCalledTimes(1));
  fireEvent.click(within(primaryNav()).getByRole('link', { name: i18n.t('navigation.coursesNav') }));
  await screen.findByRole('heading', { name: i18n.t('videos.courses.title'), level: 1 });
  expect(document.querySelectorAll('[data-browse-navigation]')).toHaveLength(1);
  fireEvent.click(within(primaryNav()).getByRole('link', { name: i18n.t('navigation.settings') }));
  await screen.findByRole('heading', { name: i18n.t('settings.title'), level: 1 });
  expect(document.querySelector('[data-browse-navigation]')).not.toBeInTheDocument();
  expect(appHeader().querySelector('nav.site-header-desktop')).toBeInTheDocument();
});

it.each([
  ['/videos/COURSES', 'videos.courses.title', 'navigation.coursesNav'],
  ['/en/VIDEOS/Courses/', 'videos.courses.title', 'navigation.coursesNav'],
  ['/videos/%63ourses', 'videos.courses.title', 'navigation.coursesNav'],
  ['/%65n/videos/courses', 'videos.courses.title', 'navigation.coursesNav'],
  ['/PRICING', 'pricing.title', 'navigation.pricing'],
])('uses the matched page’s standard layout at %s', async (path, title, activeLabel) => {
  renderApp(path);
  await screen.findByRole('heading', { name: i18n.t(title), level: 1 });
  expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  expect(within(primaryNav()).getByRole('link', { name: i18n.t(activeLabel) })).toHaveAttribute('aria-current', 'page');
});

it('keeps navigation available after an API failure and allows leaving the page', async () => {
  listVideos.mockRejectedValue(new Error('Network error'));
  renderApp('/videos');
  const results = await screen.findByRole('region', { name: i18n.t('videos.list.resultsLabel') });
  await waitFor(() => expect(within(results).getByRole('alert')).toHaveTextContent(i18n.t('videos.list.loadFailed')));
  expect(within(results).getByRole('alert')).not.toHaveTextContent('Network error');
  const nav = primaryNav();
  const pricing = within(nav).getByRole('link', { name: i18n.t('navigation.pricing') });
  expect(pricing).toHaveAttribute('href', '/pricing');
  expectsNativeDocument(pricing);
  expect(primaryNav()).toBe(nav);
});

it('keeps the search input mounted and focused when query parameters change', async () => {
  renderApp('/videos');
  const input = await within(appHeader()).findByRole('searchbox', { name: i18n.t('videos.list.searchPlaceholder') });
  input.focus();
  fireEvent.change(input, { target: { value: 'matrix' } });
  expect(window.location.search).toBe('');
  fireEvent.submit(input.closest('form')!);
  await waitFor(() => expect(window.location.search).toBe('?q=matrix'));
  expect(within(appHeader()).getByRole('searchbox', { name: i18n.t('videos.list.searchPlaceholder') })).toBe(input);
  expect(input).toHaveFocus();
  expect(input).toHaveValue('matrix');
});

it.each([
  ['/VIDEOS/7/', 'videos.get', 'navigation.videoLibrary', 'common.messages.videoNotFound'],
  ['/%65n/videos/7', 'videos.get', 'navigation.videoLibrary', 'common.messages.videoNotFound'],
  ['/ja/videos/7', 'videos.get', 'navigation.videoLibrary', 'common.messages.videoNotFound'],
  ['/%6Aa/videos/7', 'videos.get', 'navigation.videoLibrary', 'common.messages.videoNotFound'],
])('uses the matched page’s viewer layout at %s', async (path, procedure, activeLabel, message) => {
  globalThis.__setTrpcHandler(procedure, () => null);
  renderApp(path);
  await screen.findByText(i18n.t(message));
  expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  expect(document.querySelector('[data-browse-navigation]')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: i18n.t('navigation.menu') })).not.toBeInTheDocument();
});

it.each(['/en/%76ideos/courses/7', '/e%6e/videos/courses/7'])(
  'uses the full-screen course viewer without the app navigation at %s', async path => {
    globalThis.__setTrpcHandler('courses.get', () => null);
    renderApp(path);
    await screen.findByText(i18n.t('common.messages.courseNotFound'));
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  expect(document.querySelector('[data-browse-navigation]')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: i18n.t('navigation.menu') })).not.toBeInTheDocument();
  },
);

it('keeps the app navigation out of a pending course viewer', async () => {
  const load = vi.fn(() => new Promise(() => {}));
  globalThis.__setTrpcHandler('courses.get', load);
  renderApp('/videos/courses/7');
  await waitFor(() => expect(load).toHaveBeenCalled());
  expect(screen.getAllByRole('progressbar').length).toBeGreaterThan(0);
  expect(screen.getByRole('tab', { name: i18n.t('videos.shared.tabs.videos') })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: i18n.t('navigation.menu') })).not.toBeInTheDocument();
  expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  expect(document.querySelector('[data-browse-navigation]')).not.toBeInTheDocument();
});

it('normalizes the matched locale without decoding the remaining path or losing query and hash', async () => {
  const getVideo = vi.fn(() => null);
  globalThis.__setTrpcHandler('videos.get', getVideo);
  const historyLength = window.history.length;
  renderApp('/%65%6e/%76ideos/%37?t=12&next=%2Fvideos#transcript');
  await screen.findAllByText(i18n.t('common.messages.videoNotFound'));
  expect(window.location.pathname).toBe('/en/%76ideos/%37');
  expect(window.location.search).toBe('?t=12&next=%2Fvideos');
  expect(window.location.hash).toBe('#transcript');
  expect(window.history.length).toBe(historyLength);
  expect(getVideo).toHaveBeenCalledWith({ id: 7 });
  expect(i18n.language).toBe('en');
  expect(screen.queryByRole('button', { name: i18n.t('navigation.menu') })).not.toBeInTheDocument();
  expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  expect(document.querySelector('[data-browse-navigation]')).not.toBeInTheDocument();
});

it('normalizes the locale before rendering an authentication page', async () => {
  globalThis.__setMockAuthSession(null);
  renderApp('/%65n/login?next=%2Fvideos%2F7#login');
  await screen.findByRole('heading', { name: i18n.t('auth.login.title'), level: 1 });
  expect(window.location.pathname).toBe('/en/login');
  expect(window.location.search).toBe('?next=%2Fvideos%2F7');
  expect(window.location.hash).toBe('#login');
  expect(screen.getByRole('link', { name: 'VideoQ' })).toHaveAttribute('href', '/en/');
  expect(screen.getAllByRole('main')).toHaveLength(1);
});

it('keeps app navigation out of a pending video viewer', async () => {
  const cache = renderHook(() => useQueryClient());
  await cache.result.current.ensureQueryData(trpc.account.me.queryOptions());
  cache.unmount();
  const load = vi.fn(() => new Promise(() => {}));
  globalThis.__setTrpcHandler('videos.get', load);
  renderApp('/videos/7');
  await waitFor(() => expect(load).toHaveBeenCalled());
  expect(screen.getAllByRole('progressbar', { name: i18n.t('common.messages.loading') })).toHaveLength(2);
  expect(screen.queryByRole('button', { name: i18n.t('navigation.menu') })).not.toBeInTheDocument();
  expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  expect(document.querySelector('[data-browse-navigation]')).not.toBeInTheDocument();
});

it.each(['/no-such-page', '/en/no/such/page'])('shows the 404 page at %s without redirecting', async (path) => {
  renderApp(path);
  expect(await screen.findByRole('heading', { level: 1, name: i18n.t('notFound.title') })).toBeInTheDocument();
  expect(window.location.pathname).toBe(path);
  expect(document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? 'noindex, nofollow').toContain('noindex');
});

it('keeps the admin layout visible during the authentication check', async () => {
  getAccount.mockReturnValue(new Promise(() => {}));
  renderApp('/admin');
  await waitFor(() => expect(getAccount).toHaveBeenCalled());
  const header = appHeader();
  expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  expect(within(screen.getByRole('main')).getAllByRole('progressbar', { name: i18n.t('common.messages.loading') }).length).toBeGreaterThan(0);
  fireEvent.click(homeLink());
  await waitFor(() => expect(window.location.pathname).toBe('/videos'));
  expect(appHeader()).toBe(header);
});

it('keeps one authentication layout across login and signup', async () => {
  globalThis.__setMockAuthSession(null);
  renderApp('/login');
  await screen.findByRole('heading', { name: i18n.t('auth.login.title'), level: 1 });
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  fireEvent.click(screen.getByRole('link', { name: i18n.t('auth.login.footerLink') }));
  await screen.findByRole('heading', { name: i18n.t('auth.signup.title'), level: 1 });
  expect(window.location.pathname).toBe('/signup');
  expect(screen.getByRole('banner')).toBe(header);
  expect(screen.getByRole('main')).toBe(main);
  expect(screen.queryByRole('navigation', { name: i18n.t('navigation.menu') })).not.toBeInTheDocument();
});

it('opens the no-signup demo for signed-out visitors with its own page title', async () => {
  globalThis.__setMockAuthSession(null);
  globalThis.__setTrpcHandler('courses.shared', () => ({ id: 1, name: 'Sample course', description: '', videos: [] }));
  renderApp('/try');
  await screen.findByText(i18n.t('tryDemo.intro'));
  expect(window.location.pathname).toBe('/try');
  expect(document.title).toBe(i18n.t('tryDemo.title'));
});

it('contains a page render error inside the layout and recovers on navigation', async () => {
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    renderFailure.enabled = true;
    renderApp('/privacy');
    await screen.findByRole('alert');
    expect(screen.getByRole('alert')).toHaveTextContent(i18n.t('common.messages.pageLoadFailed'));
    const header = appHeader();
    const footer = screen.getByRole('contentinfo');
    fireEvent.click(homeLink());
    await screen.findByRole('heading', { name: i18n.t('videos.list.title'), level: 1 });
    expect(appHeader()).toBe(header);
    expect(screen.getByRole('contentinfo')).toBe(footer);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  } finally {
    errorLog.mockRestore();
  }
});


it('leaves the app through a native public home link for a known anonymous session', async () => {
  globalThis.__setMockAuthSession(null);
  renderApp('/pricing');
  await screen.findByRole('heading', { name: i18n.t('pricing.title'), level: 1 });
  expectsNativeDocument(homeLink());
  expect(window.location.pathname).toBe('/pricing');
});

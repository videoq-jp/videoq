import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { TRPC_UNAUTHORIZED_EVENT } from '@/lib/trpc';
import TeachingConnectPage from './TeachingConnectPage';
type Fixture = { user: { id: string; email: string } | null; navigate: ReturnType<typeof vi.fn> };
const fixture = vi.hoisted<Fixture>(() => ({ user: { id: 'alice', email: 'alice@school.example' }, navigate: vi.fn() }));
vi.mock('@/lib/authSession', () => ({ useAuthSession: () => ({ data: { user: fixture.user }, isPending: false }) }));
vi.mock('@/lib/i18n', () => ({ useI18nNavigate: () => fixture.navigate }));
vi.mock('react-router', () => ({ useLocation: () => ({ pathname: '/ja/teaching/connect', search: '?ticket=' + 'a'.repeat(64) }) }));
function mount() { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TeachingConnectPage /></QueryClientProvider>); }
const review = { provider: 'classroom', title: 'Math', teacherName: 'Teacher A', contextId: 'class-a', courses: [{ id: 12, name: 'Basic' }, { id: 13, name: 'Advanced' }] };
beforeEach(() => {
  if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false;
  if (!Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {};
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
  fixture.user = { id: 'alice', email: 'alice@school.example' };vi.clearAllMocks(); });
afterEach(() => { cleanup();vi.unstubAllGlobals(); });
it('requires independent VideoQ login before retrieving a connection request', () => {
  fixture.user = null;const fetch = vi.fn();vi.stubGlobal('fetch', fetch);mount();
  fireEvent.click(screen.getByRole('button', { name: 'auth.teachingConnect.login' }));
  expect(fetch).not.toHaveBeenCalled();expect(fixture.navigate).toHaveBeenCalledWith(expect.stringContaining('/login?next='));
});
it.each(['classroom', 'moodle'])('connects only the selected owned course for %s', async provider => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ ...review, provider })).mockResolvedValueOnce(Response.json({ courseId: 13 }));vi.stubGlobal('fetch', fetch);mount();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: 'Advanced' }));
  expect(screen.getByText(/alice@school.example/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'auth.teachingConnect.connect' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('auth.teachingConnect.success'));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ ticket: 'a'.repeat(64), courseId: 13 });
});
it('shows a connection conflict without claiming success or overwriting another teacher', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(review)).mockResolvedValueOnce(Response.json({}, { status: 409 })));mount();
  await screen.findByRole('combobox');fireEvent.click(screen.getByRole('button', { name: 'auth.teachingConnect.connect' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('auth.teachingConnect.conflict');
  expect(screen.queryByText('auth.teachingConnect.success')).not.toBeInTheDocument();
});
it.each([
  ['a review without courses', Response.json({ ...review, courses: undefined })],
  ['a null review', Response.json(null)],
  ['an HTML page', new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } })],
])('shows an error instead of crashing for %s', async (_name, response) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response));mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('auth.teachingConnect.reviewError');
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});
it('shows an error and asks the session to revalidate on 401', async () => {
  const unauthorized = vi.fn();window.addEventListener(TRPC_UNAUTHORIZED_EVENT, unauthorized);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, { status: 401 })));mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('auth.teachingConnect.reviewError');
  expect(unauthorized).toHaveBeenCalledTimes(1);
  window.removeEventListener(TRPC_UNAUTHORIZED_EVENT, unauthorized);
});

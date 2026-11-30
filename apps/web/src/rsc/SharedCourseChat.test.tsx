import { StrictMode } from 'react';
import type { TFunction } from 'i18next';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, data, RouterProvider, useLoaderData } from 'react-router';
import { ServerSharedCourseChat } from './ServerSharedCourseChat';
import { SharedCourseBoundary } from './SharedCourseBoundary';
import { SharedCourseAdmission } from './shared-course-admission';
import { shouldRevalidate } from './shared-course-access-route';
import { ChatPanel } from '../components/chat/ChatPanel';
import { apiClient } from '../lib/api';
import { conversationStorageKey } from '../application/conversation-selection';
const { session } = vi.hoisted(() => ({ session: { isPending: false, data: null as { user: { id: string } } | null, error: null, refetch: vi.fn() } }));
vi.unmock('react-router');
vi.mock('../lib/authSession', () => ({ useAuthSession: () => session }));
vi.mock('../i18n/config', () => ({ default: { language: 'en', on: vi.fn(), off: vi.fn(), changeLanguage: vi.fn() } }));
const t = ((key: string) => key) as TFunction;
const scope = { slug: 'sample', courseId: 42, locale: 'en' as const };
const props = { ...scope, snapshot: 'initial', action: '/share/sample/_access', t };
function setup(holdAccess?: Promise<void>, cookieOwner?: { subject: string | null }) {
  const state = () => ({ ...scope, snapshot: crypto.randomUUID() });
  const resource = vi.fn(async ({ request }: { request: Request }) => { await holdAccess; const url = new URL(request.url); return data({ access: { ok: true,
    view: url.searchParams.get('_view'), request: url.searchParams.get('_request'), slug: scope.slug, courseId: scope.courseId,
    subject: cookieOwner ? cookieOwner.subject : session.data?.user.id ?? null, expiresAt: (cookieOwner ? cookieOwner.subject !== null : !!session.data) ? '2099-01-01T00:00:00Z' : null } }); });
  function Frame() { const current = useLoaderData<ReturnType<typeof state>>(); return <SharedCourseBoundary {...current} checking={<p>Checking link</p>} failure={<p>Link failed</p>} retry={<button>Retry link</button>}>
    <ServerSharedCourseChat {...props} {...current} />
  </SharedCourseBoundary>; }
  const router = createMemoryRouter([{ id: 'main', path: '/', loader: state, element: <Frame /> }, { path: '/share/:slug/_access', loader: resource, shouldRevalidate }],
    { hydrationData: { loaderData: { main: state() } } });
  render(<StrictMode><RouterProvider router={router} /></StrictMode>); return { router, resource };
}
beforeEach(() => { localStorage.clear(); session.isPending = false; session.data = null; session.refetch.mockReset(); globalThis.__setMockLanguage('en');
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false); vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('prepares the exact original public composer DOM without activating auth or course reads', () => {
  const original = render(<ChatPanel courseId={42} shareToken="sample" showTitle={false} className="min-h-0 flex-1 border-0" />);
  const normalize = (container: HTMLElement) => { const clone = container.cloneNode(true) as HTMLElement;
    for (const node of clone.querySelectorAll('*')) { const attrs = [...node.attributes].sort((a, b) => a.name.localeCompare(b.name));
      for (const attr of attrs) node.removeAttribute(attr.name); for (const attr of attrs) node.setAttribute(attr.name, attr.value); }
    return clone.innerHTML; };
  const expected = normalize(original.container); original.unmount();
  const prepared = render(<SharedCourseAdmission value={{ ...scope, ready: true, subscribePause: () => () => {} }}><ServerSharedCourseChat {...props} /></SharedCourseAdmission>);
  expect(normalize(prepared.container)).toBe(expected); expect(session.refetch).not.toHaveBeenCalled();
});
it('hands a prepared Enter question to the original public stream once after verification', async () => {
  const stream = vi.spyOn(apiClient, 'chatStream').mockImplementation(async function* () { yield { type: 'done', chat_log_id: 42, feedback: null }; });
  const app = setup(); expect(app.resource).not.toHaveBeenCalled(); const input = screen.getByLabelText('chat.placeholder');
  fireEvent.change(input, { target: { value: 'Prepared question' } }); fireEvent.keyDown(screen.getByLabelText('chat.placeholder'), { key: 'Enter' });
  fireEvent.keyDown(screen.getByLabelText('chat.placeholder'), { key: 'Enter' });
  await waitFor(() => expect(stream).toHaveBeenCalledTimes(1));
  expect(stream.mock.calls[0][0]).toMatchObject({ course_id: 42, messages: [{ role: 'user', content: 'Prepared question' }] });
  expect(JSON.stringify(stream.mock.calls[0])).toContain('sample'); expect(app.resource).toHaveBeenCalledTimes(1);
});
it('preserves typing through lazy activation without sending a question', async () => {
  const stream = vi.spyOn(apiClient, 'chatStream'); const app = setup();
  fireEvent.change(screen.getByLabelText('chat.placeholder'), { target: { value: 'Draft while loading' } });
  await waitFor(() => expect(app.resource).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByLabelText('chat.placeholder')).toHaveValue('Draft while loading'));
  expect(stream).not.toHaveBeenCalled();
});
it('discards prepared input when scope changes before interaction', () => {
  const wrap = (slug: string) => <SharedCourseAdmission value={{ ...scope, slug, ready: true, subscribePause: () => () => {} }}><ServerSharedCourseChat {...props} slug={slug} /></SharedCourseAdmission>;
  const root = render(wrap('sample')); fireEvent.change(screen.getByLabelText('chat.placeholder'), { target: { value: 'Old draft' } });
  root.rerender(wrap('another')); expect(screen.getByLabelText('chat.placeholder')).toHaveValue('');
});
it('does not restore the old prepared draft after observed owner A -> B -> A', async () => {
  session.data = { user: { id: 'A' } }; const app = setup(); fireEvent.change(screen.getByLabelText('chat.placeholder'), { target: { value: 'A draft' } });
  await waitFor(() => expect(app.resource).toHaveBeenCalledTimes(1));
  session.data = { user: { id: 'B' } }; await act(async () => { await app.router.revalidate(); });
  await waitFor(() => expect(screen.getByLabelText('chat.placeholder')).toHaveValue(''));
  session.data = { user: { id: 'A' } }; await act(async () => { await app.router.revalidate(); });
  await waitFor(() => expect(screen.getByLabelText('chat.placeholder')).toHaveValue(''));
});

it('keeps composer focus and selection while the original input replaces the prepared input', async () => {
  let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; });
  const app = setup(held); await act(async () => { screen.getByLabelText('chat.placeholder').focus(); });
  const prepared = screen.getByLabelText<HTMLInputElement>('chat.placeholder');
  fireEvent.change(prepared, { target: { value: 'Typing draft' } }); prepared.setSelectionRange(2, 5, 'backward');
  await waitFor(() => expect(app.resource).toHaveBeenCalledTimes(1));
  await act(async () => { release(); });
  await waitFor(() => expect(screen.getByLabelText('chat.placeholder')).not.toBe(prepared));
  const input = screen.getByLabelText<HTMLInputElement>('chat.placeholder');
  expect(input).toHaveFocus(); expect(input).toHaveValue('Typing draft'); expect(input.selectionStart).toBe(2); expect(input.selectionEnd).toBe(5); expect(input.selectionDirection).toBe('backward');
});

it('drops a queued A question when the Server discovers that the cookie belongs to B', async () => {
  const stream = vi.spyOn(apiClient, 'chatStream'); session.data = { user: { id: 'A' } };
  const app = setup(undefined, { subject: 'B' });
  fireEvent.change(screen.getByLabelText('chat.placeholder'), { target: { value: 'A private draft' } });
  fireEvent.keyDown(screen.getByLabelText('chat.placeholder'), { key: 'Enter' });
  await screen.findByRole('button', { name: 'chat.retry' });
  await waitFor(() => expect(session.refetch).toHaveBeenCalledTimes(1)); expect(stream).not.toHaveBeenCalled();
  session.data = { user: { id: 'B' } }; await act(async () => { await app.router.revalidate(); });
  await waitFor(() => expect(screen.getByLabelText('chat.placeholder')).toHaveValue(''));
  expect(stream).not.toHaveBeenCalled();
});

it.each([null, 'A'])('restores only the verified owner saved shared conversation without composer interaction: %s', async owner => {
  session.data = owner ? { user: { id: owner } } : null;
  const id = '12345678-1234-4234-8234-123456789012';
  localStorage.setItem(conversationStorageKey(owner ?? 'visitor', 42, 'sample'), JSON.stringify({ selected: { id, restore: true }, knownIds: [id] }));
  const detail = vi.fn().mockResolvedValue({ turns: [], hasMore: false, isGenerating: false }); globalThis.__setTrpcHandler('chat.conversation', detail);
  const app = setup(); await waitFor(() => expect(detail).toHaveBeenCalled());
  // StrictMode can restart the abortable read; every attempt must use this owner/route's saved UUID.
  expect(detail.mock.calls.length).toBeLessThanOrEqual(2);
  for (const call of detail.mock.calls) expect(call[0]).toMatchObject({ courseId: 42, conversationId: id, shareSlug: 'sample' });
  expect(app.resource).toHaveBeenCalledTimes(1);
});
it('uses another owner saved metadata only as a loading hint and never requests their conversation', async () => {
  const id = '12345678-1234-4234-8234-123456789012';
  localStorage.setItem(conversationStorageKey('another', 42, 'sample'), JSON.stringify({ selected: { id, restore: true }, knownIds: [id] }));
  const detail = vi.fn(); globalThis.__setTrpcHandler('chat.conversation', detail); const app = setup();
  await waitFor(() => expect(app.resource).toHaveBeenCalledTimes(1)); await waitFor(() => expect(screen.getByLabelText('chat.placeholder')).toBeEnabled());
  expect(detail).not.toHaveBeenCalled();
});

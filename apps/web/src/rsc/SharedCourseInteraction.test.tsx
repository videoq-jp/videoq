import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, data, RouterProvider, useLoaderData } from 'react-router';
import SharedCourseInteraction from './SharedCourseInteraction';
import { SharedCourseBoundary } from './SharedCourseBoundary';
import { useSharedInteractionAdmission } from './shared-interaction-admission';
import { shouldRevalidate } from './shared-course-access-route';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
import type { SharedCourseChatIslandProps } from './SharedCourseChatIsland';
const { session, chat, qa } = vi.hoisted(() => {
  const session: { isPending: boolean; data: { user: { id: string } } | null; error: { status: number } | null; refetch: ReturnType<typeof vi.fn> } = { isPending: false, data: { user: { id: 'A' } }, error: null, refetch: vi.fn() };
  return { session, chat: vi.fn(), qa: vi.fn() };
});
vi.unmock('react-router');
vi.mock('../lib/authSession', () => ({ useAuthSession: () => session }));
vi.mock('./SharedCourseChatIsland', () => ({ default: function MockChat(props: SharedCourseChatIslandProps) {
  chat(props); const admitted = useSharedInteractionAdmission(props);
  return <input aria-label="Chat" disabled={!admitted} defaultValue={props.initialInput ?? ''} />;
} }));
vi.mock('./SharedCourseQaIsland', () => ({ default: function MockQa(props: SharedCourseChatIslandProps) {
  qa(props); return <button disabled={!useSharedInteractionAdmission(props)}>QA</button>;
} }));
function setup({ kind = 'chat', handoffSubject = 'A' }: { kind?: 'chat' | 'qa'; handoffSubject?: string | null } = {}) {
  const state = { slug: 'sample', courseId: 42, locale: 'en' as const, snapshot: crypto.randomUUID(), kind };
  const owner = { value: session.data?.user.id ?? null }, ownerChanged = vi.fn();
  const reply = (request: Request) => { const url = new URL(request.url); return { access: { ok: true, view: url.searchParams.get('_view'), request: url.searchParams.get('_request'),
    slug: 'sample', courseId: 42, subject: owner.value, expiresAt: owner.value ? '2099-01-01T00:00:00Z' : null } }; };
  let respond: (request: Request) => ReturnType<typeof reply> | Promise<ReturnType<typeof reply>> = reply;
  const resource = vi.fn(async ({ request }: { request: Request }) => data(await respond(request)));
  function Frame() { const current = useLoaderData<typeof state>(); return <SharedCourseBoundary {...current}
    checking={<p>Checking link</p>} failure={<p>Link failed</p>} retry={<button>Retry link</button>}>
    <SharedCourseInteraction {...current} active action="/share/sample/_access" handoff={{ subject: handoffSubject, input: 'Prepared draft', send: { id: 'queued', question: 'Prepared question' } }}
      onOwnerChange={ownerChanged} onComposerFocus={vi.fn()} onVideoPlay={vi.fn()} loading={<p>Checking interaction</p>}
      failure={<p>Failed interaction</p>} retry={<button>Retry interaction</button>} />
  </SharedCourseBoundary>; }
  const router = createMemoryRouter([{ id: 'main', path: '/', loader: () => ({ ...state, snapshot: crypto.randomUUID() }), element: <Frame /> },
    { path: '/share/:slug/_access', loader: resource, shouldRevalidate }], { hydrationData: { loaderData: { main: state } } });
  render(<StrictMode><RouterProvider router={router} /></StrictMode>);
  return { state, owner, resource, router, ownerChanged, reply, respond: (next: typeof respond) => { respond = next; } };
}
beforeEach(() => { session.isPending = false; session.data = { user: { id: 'A' } }; session.error = null; session.refetch.mockReset().mockResolvedValue(undefined); chat.mockReset(); qa.mockReset();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false); vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('mounts only the selected original island after a matching Server owner check in StrictMode', async () => {
  const app = setup(); expect(await screen.findByLabelText('Chat')).toBeEnabled();
  expect(app.resource).toHaveBeenCalledTimes(1); expect(chat.mock.lastCall![0]).toMatchObject({ initialInput: 'Prepared draft', initialSend: { id: 'queued' }, subject: 'A' });
  expect(qa).not.toHaveBeenCalled();
});
it('does not start access checks while auth is pending or unavailable', async () => {
  session.isPending = true; const app = setup(); expect(app.resource).not.toHaveBeenCalled();
  session.isPending = false; session.error = { status: 500 }; await act(async () => { await app.router.revalidate(); });
  expect(app.resource).not.toHaveBeenCalled(); expect(screen.getByText('Failed interaction')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Retry interaction' }));
  await waitFor(() => expect(session.refetch).toHaveBeenCalledTimes(1));
});
it('rejects prepared payloads owned by a different account', async () => {
  setup({ handoffSubject: 'B' }); await screen.findByLabelText('Chat');
  expect(chat.mock.lastCall![0].initialInput).toBeUndefined(); expect(chat.mock.lastCall![0].initialSend).toBeUndefined();
});
it('never replays an A handoff after verified A -> B -> A', async () => {
  const app = setup(); await screen.findByLabelText('Chat');
  app.owner.value = 'B'; session.data = { user: { id: 'B' } }; await act(async () => { await app.router.revalidate(); });
  await waitFor(() => expect(chat.mock.lastCall![0].subject).toBe('B'));
  expect(chat.mock.lastCall![0].initialSend).toBeUndefined(); expect(screen.getByLabelText('Chat')).toHaveValue('');
  app.owner.value = 'A'; session.data = { user: { id: 'A' } }; await act(async () => { await app.router.revalidate(); });
  await waitFor(() => expect(chat.mock.lastCall![0].subject).toBe('A'));
  expect(chat.mock.lastCall![0].initialInput).toBeUndefined(); expect(chat.mock.lastCall![0].initialSend).toBeUndefined();
});
it('refreshes the cookie identity once on Server mismatch and does not mount old composer', async () => {
  const app = setup(); await screen.findByLabelText('Chat'); app.owner.value = 'B';
  fireEvent(window, new Event(SESSION_CHECK_EVENT)); await screen.findByRole('button', { name: 'Retry interaction' });
  await waitFor(() => expect(session.refetch).toHaveBeenCalledTimes(1)); expect(screen.getByLabelText('Chat')).not.toBeVisible();
});
it('connects QA to the same Server check without mounting chat', async () => {
  setup({ kind: 'qa' }); expect(await screen.findByRole('button', { name: 'QA' })).toBeEnabled(); expect(chat).not.toHaveBeenCalled(); expect(qa.mock.lastCall![0]).toMatchObject({ courseId: 42, subject: 'A', slug: 'sample' });
});

it('checks visitor capability without borrowing a signed-in handoff', async () => {
  session.data = null; const app = setup({ handoffSubject: 'A' });
  expect(await screen.findByLabelText('Chat')).toBeEnabled(); expect(app.resource).toHaveBeenCalledTimes(1);
  expect(chat.mock.lastCall![0]).toMatchObject({ subject: null }); expect(chat.mock.lastCall![0].initialSend).toBeUndefined();
});
it('retains the same-owner input through fresh Server capability verification', async () => {
  const app = setup(); const input = await screen.findByLabelText('Chat'); fireEvent.change(input, { target: { value: 'Continued draft' } });
  fireEvent.blur(window); expect(input).not.toBeVisible(); fireEvent.focus(window);
  await waitFor(() => expect(input).toBeVisible()); expect(screen.getByLabelText('Chat')).toBe(input); expect(input).toHaveValue('Continued draft');
  expect(app.resource).toHaveBeenCalledTimes(2);
});
it('aborts a held old-owner access read before admitting a different owner', async () => {
  const app = setup(); await screen.findByLabelText('Chat'); let complete!: () => void, signal!: AbortSignal;
  app.respond(request => { signal = request.signal; const result = app.reply(request); return new Promise(resolve => { complete = () => resolve(result); }); });
  fireEvent(window, new Event(SESSION_CHECK_EVENT)); await waitFor(() => expect(app.resource).toHaveBeenCalledTimes(2));
  app.respond(app.reply); app.owner.value = 'B'; session.data = { user: { id: 'B' } };
  await act(async () => { await app.router.revalidate(); }); await waitFor(() => expect(chat.mock.lastCall![0].subject).toBe('B'));
  expect(signal.aborted).toBe(true); await act(async () => { complete(); });
  expect(chat.mock.lastCall![0].subject).toBe('B'); expect(chat.mock.lastCall![0].initialSend).toBeUndefined();
});

it('does not replay an accepted prepared send after a transient auth failure remount', async () => {
  const app = setup(); await screen.findByLabelText('Chat');
  await act(async () => { chat.mock.lastCall![0].onInitialSendAccepted?.('queued'); });
  session.error = { status: 500 }; await act(async () => { await app.router.revalidate(); });
  expect(screen.queryByLabelText('Chat')).not.toBeInTheDocument();
  session.error = null; await act(async () => { await app.router.revalidate(); });
  await screen.findByLabelText('Chat'); expect(chat.mock.lastCall![0].initialSend).toBeUndefined();
});

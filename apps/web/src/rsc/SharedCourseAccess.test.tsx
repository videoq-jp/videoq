import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, data, RouterProvider, useLoaderData } from 'react-router';
import { SharedCourseBoundary } from './SharedCourseBoundary';
import { SharedCourseAccess } from './SharedCourseAccess';
import { useSharedInteractionAdmission } from './shared-interaction-admission';
import { shouldRevalidate } from './shared-course-access-route';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
import type { SharedInteractionScope } from './shared-interaction-admission';

vi.unmock('react-router');
function Control(props: SharedInteractionScope) {
  return <input aria-label="Private draft" disabled={!useSharedInteractionAdmission(props)} />;
}
function setup(subject: string | null = 'member') {
  const frame = { slug: 'sample', courseId: 42, locale: 'en' as 'ja' | 'en', subject, expiresAt: '2099-01-01T00:00:00Z' };
  const snapshot = () => ({ ...frame, snapshot: crypto.randomUUID() });
  const reply = (request: Request) => {
    const url = new URL(request.url);
    return { access: { ok: true as const, view: url.searchParams.get('_view')!, request: url.searchParams.get('_request')!,
      slug: frame.slug, courseId: frame.courseId, subject: frame.subject, expiresAt: frame.subject === null ? null : frame.expiresAt } };
  };
  type Reply = ReturnType<typeof reply>;
  type Failure = { access: { ok: false; view: string; request: string; status: number } };
  let respond: (request: Request) => Reply | Failure | Promise<Reply | Failure> = reply;
  const resource = vi.fn(async ({ request }: { request: Request }) => {
    const result = await respond(request); return data(result, { status: result.access.ok ? 200 : result.access.status });
  });
  const main = vi.fn(snapshot), mismatch = vi.fn();
  function Frame() {
    const state = useLoaderData<ReturnType<typeof snapshot>>();
    return <SharedCourseBoundary {...state} checking={<p role="status">Checking link</p>} failure={<p role="alert">Link failed</p>} retry={<button>Retry link</button>}>
      <SharedCourseAccess {...state} action={`${state.locale === 'en' ? '/en' : ''}/share/${state.slug}/_access`} onIdentityMismatch={mismatch}
        loading={<p role="status">Checking interaction</p>} failure={<p role="alert">Interaction failed</p>} retry={<button>Retry interaction</button>}>
        <Control {...state} />
      </SharedCourseAccess>
    </SharedCourseBoundary>;
  }
  const router = createMemoryRouter([{ id: 'main', path: '/', loader: main, element: <Frame /> },
    { path: '/share/:slug/_access', loader: resource, shouldRevalidate }, { path: '/en/share/:slug/_access', loader: resource, shouldRevalidate },
  ], { hydrationData: { loaderData: { main: snapshot() } } });
  render(<StrictMode><RouterProvider router={router} /></StrictMode>);
  return { frame, resource, main, mismatch, router, reply, respond: (handler: typeof respond) => { respond = handler; } };
}
beforeEach(() => { vi.spyOn(document, 'hidden', 'get').mockReturnValue(false); vi.spyOn(document, 'hasFocus').mockReturnValue(true); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

it('fails closed without interaction admission', () => {
  render(<Control slug="sample" courseId={42} locale="en" subject={null} />);
  expect(screen.getByLabelText('Private draft')).toBeDisabled();
});
it.each([null, 'member'])('checks the current visitor/owner once in StrictMode before mounting interaction content: %s', async subject => {
  const app = setup(subject);
  expect(await screen.findByLabelText('Private draft')).toBeEnabled();
  expect(app.resource).toHaveBeenCalledTimes(1); expect(app.mismatch).not.toHaveBeenCalled();
});
it('retains the same owner draft while pausing and verifying a fresh Server view', async () => {
  const app = setup(); const input = await screen.findByLabelText('Private draft');
  fireEvent.change(input, { target: { value: 'Same-owner draft' } });
  fireEvent.blur(window); expect(input).not.toBeVisible(); expect(input).toBeDisabled();
  fireEvent.focus(window);
  await waitFor(() => expect(input).toBeVisible());
  expect(screen.getByLabelText('Private draft')).toBe(input); expect(input).toHaveValue('Same-owner draft');
  expect(app.main).toHaveBeenCalledTimes(1); expect(app.resource).toHaveBeenCalledTimes(2);
});
it('rejects a new cookie owner without polling repeatedly while the client identity is unchanged', async () => {
  const app = setup(); const input = await screen.findByLabelText('Private draft');
  fireEvent.change(input, { target: { value: 'Owner A draft' } });
  app.respond(request => ({ access: { ...app.reply(request).access, subject: 'another' } }));
  fireEvent(window, new Event(SESSION_CHECK_EVENT));
  await screen.findByRole('button', { name: 'Retry interaction' });
  expect(input).not.toBeVisible(); expect(input).toBeDisabled();
  // The retry UI commits before the identity notification's passive effect.
  await waitFor(() => expect(app.mismatch).toHaveBeenCalledTimes(1)); expect(app.resource).toHaveBeenCalledTimes(2);
  app.frame.subject = 'another'; app.respond(app.reply);
  await act(async () => { await app.router.revalidate(); });
  const next = await screen.findByLabelText('Private draft');
  expect(next).toBeEnabled(); expect(next).toHaveValue(''); expect(next).not.toBe(input);
});
it('retries a transient access failure without mounting a cached interaction', async () => {
  const app = setup(); await screen.findByLabelText('Private draft');
  app.respond(request => { const { access } = app.reply(request); return { access: { ok: false, view: access.view, request: access.request, status: 503 } }; });
  fireEvent(window, new Event(SESSION_CHECK_EVENT));
  await screen.findByRole('button', { name: 'Retry interaction' });
  expect(screen.getByLabelText('Private draft')).not.toBeVisible();
  app.respond(app.reply); fireEvent.click(screen.getByRole('button', { name: 'Retry interaction' }));
  await waitFor(() => expect(screen.getByLabelText('Private draft')).toBeVisible());
});
it('aborts a held access check before revalidation and ignores its late response', async () => {
  const app = setup(); await screen.findByLabelText('Private draft');
  let finish!: () => void, signal!: AbortSignal;
  app.respond(request => { signal = request.signal; const result = app.reply(request); return new Promise(resolve => { finish = () => resolve(result); }); });
  fireEvent(window, new Event(SESSION_CHECK_EVENT));
  await waitFor(() => expect(app.resource).toHaveBeenCalledTimes(2));
  app.respond(app.reply); fireEvent(window, new Event(SESSION_CHECK_EVENT));
  expect(signal.aborted).toBe(true);
  await waitFor(() => expect(screen.getByLabelText('Private draft')).toBeVisible());
  await act(async () => { finish(); });
  expect(screen.getByLabelText('Private draft')).toBeEnabled(); expect(app.mismatch).not.toHaveBeenCalled();
});
it.each(['slug', 'courseId', 'locale', 'subject'] as const)('discards a held %s check after switching away and back', async field => {
  const app = setup(); await screen.findByLabelText('Private draft');
  let finish!: () => void;
  app.respond(request => { const result = app.reply(request); return new Promise(resolve => { finish = () => resolve(result); }); });
  fireEvent(window, new Event(SESSION_CHECK_EVENT)); await waitFor(() => expect(app.resource).toHaveBeenCalledTimes(2));
  if (field === 'slug') app.frame.slug = 'another'; else if (field === 'courseId') app.frame.courseId = 43; else if (field === 'locale') app.frame.locale = 'ja'; else app.frame.subject = 'another';
  app.respond(app.reply); fireEvent(window, new Event(SESSION_CHECK_EVENT));
  await waitFor(() => expect(screen.getByLabelText('Private draft')).toBeVisible());
  app.frame.slug = 'sample'; app.frame.courseId = 42; app.frame.locale = 'en'; app.frame.subject = 'member';
  await act(async () => { await app.router.revalidate(); finish(); });
  await waitFor(() => expect(screen.getByLabelText('Private draft')).toBeVisible());
  expect(screen.getByLabelText('Private draft')).toHaveValue('');
});

it('hides expired identity data until an explicit fresh verification succeeds', async () => {
  vi.useFakeTimers();
  const app = setup(); app.frame.expiresAt = new Date(Date.now() + 1000).toISOString();
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByLabelText('Private draft')).toBeEnabled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(screen.getByLabelText('Private draft')).not.toBeVisible(); expect(app.mismatch).toHaveBeenCalledTimes(1);
  expect(app.resource).toHaveBeenCalledTimes(1);
  app.frame.expiresAt = new Date(Date.now() + 10000).toISOString();
  fireEvent.click(screen.getByRole('button', { name: 'Retry interaction' }));
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByLabelText('Private draft')).toBeEnabled(); expect(app.resource).toHaveBeenCalledTimes(2);
});

it('times out and aborts a held initial check without mounting interaction content', async () => {
  vi.useFakeTimers();
  const app = setup(); let signal!: AbortSignal;
  app.respond(request => { signal = request.signal; return new Promise(() => {}); });
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(signal.aborted).toBe(true); expect(screen.queryByLabelText('Private draft')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Retry interaction' })).toBeVisible();
});

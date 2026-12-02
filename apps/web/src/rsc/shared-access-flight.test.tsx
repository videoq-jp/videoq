import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { render, screen, cleanup, act, fireEvent, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter, data, RouterProvider, useLoaderData } from 'react-router';
import { SharedCourseAccess } from './SharedCourseAccess';
import { SharedCourseBoundary, sharedViewStatus } from './SharedCourseBoundary';
import { useSharedInteractionAdmission } from './shared-interaction-admission';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
import { sharedAccessDecision, type AccessAttempt, type AccessResponse } from './shared-access-decision';

vi.unmock('react-router');

const fixture = join(process.cwd(), 'src/rsc/shared-access-flight.fixture.mjs');
const scope = { slug: 'sample', courseId: 42, locale: 'ja' as const, subject: 'A', snapshot: 'fresh' };
let output: string;
const observations: Record<string, unknown>[] = [];
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
beforeAll(() => {
  output = mkdtempSync(join(tmpdir(), 'videoq-access-flight-'));
  execFileSync(process.execPath, [fixture, 'prepare', output], { maxBuffer: 4 * 1024 * 1024 });
}, 30000);
afterAll(() => {
  if (process.env.VIDEOQ_ACCESS_FLIGHT_RESULT) writeFileSync(process.env.VIDEOQ_ACCESS_FLIGHT_RESULT, JSON.stringify({
    node: process.version, transport: 'isolated metadata; real Vite/plugin-rsc build; no app server', observations,
  }, null, 2), { flag: 'wx', mode: 0o600 });
  if (output) rmSync(output, { recursive: true });
});
function encode(access: AccessResponse) {
  return new Uint8Array(execFileSync(process.execPath, [fixture, 'encode', output], {
    input: JSON.stringify({ type: 'render', loaderData: { access: { access } } }), maxBuffer: 1024 * 1024,
  }));
}
function decode(bytes: Uint8Array): { loaderData: { access: { access: AccessResponse } } } {
  return JSON.parse(execFileSync(process.execPath, [fixture, 'decode', output], { input: bytes }).toString());
}
const response: AccessResponse = { ok: true, view: 'base', request: 'current', slug: 'sample', courseId: 42, subject: 'A', expiresAt: '2099-01-01' };
afterEach(cleanup);

it('decodes real Flight metadata and admits the normal current scope', async () => {
  const lifetime = {};
  const attempt: AccessAttempt = { lifetime, snapshot: 'fresh', token: 'current', expired: false };
  const bytes = encode(response);
  const decoded = await Promise.resolve(decode(bytes));
  expect(bytes.byteLength).toBeGreaterThan(0); expect(decoded.loaderData.access.access).toEqual(response);
  const verdict = sharedAccessDecision(scope, 'base', lifetime, attempt, true, decoded.loaderData.access.access, false, false);
  expect(verdict.accepted).toBe(true);
  render(<input aria-label="Contract admission" disabled={!verdict.accepted} />);
  expect(screen.getByLabelText('Contract admission')).toBeEnabled();
  observations.push({ case: 'normal', bytes: bytes.byteLength, sha256: digest(bytes), decoded: true, verdict, enabled: true });
});

it('delivers old nonempty Flight after ABA to the production decision, then admits only a fresh attempt', async () => {
  const oldLifetime = {}, lifetime = {};
  const oldAttempt: AccessAttempt = { lifetime: oldLifetime, snapshot: 'fresh', token: 'current', expired: false };
  const bytes = encode(response);
  // Decode is deliberately released after lifetime invalidation. The transport
  // is noncooperative; the production abort behavior itself is unchanged.
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const controller = new AbortController();
  const pending = held.then(() => decode(bytes));
  controller.abort(); release();
  const decoded = await pending;
  expect(controller.signal.aborted).toBe(true); expect(decoded.loaderData.access.access).toEqual(response);
  const next: AccessAttempt = { lifetime, snapshot: 'fresh', token: 'new', expired: false };
  // Production consumes late data against the CURRENT attempt, not the old one.
  const old = sharedAccessDecision(scope, 'base', lifetime, next, true, decoded.loaderData.access.access, false, false);
  expect(old.belongs).toBe(false); expect(old.accepted).toBe(false);
  expect(sharedAccessDecision(scope, 'base', lifetime, oldAttempt, true, decoded.loaderData.access.access, false, false).belongs).toBe(false);
  render(<div hidden={!old.accepted}><input aria-label="Old contract content" /></div>);
  expect(screen.getByLabelText('Old contract content')).not.toBeVisible();
  const effects = vi.fn(); if (old.belongs) effects(); expect(effects).not.toHaveBeenCalled();
  expect(sharedViewStatus({ snapshot: 'previous', status: 'checking' }, 'previous')).toBe('checking');
  const fresh = sharedAccessDecision(scope, 'base', lifetime, next, true, { ...response, request: 'new' }, false, false);
  expect(sharedViewStatus({ snapshot: 'previous', status: 'checking' }, 'fresh')).toBe('ready');
  expect(fresh.accepted).toBe(true);
  if (fresh.belongs) effects(); expect(effects).toHaveBeenCalledTimes(1);
  observations.push({ case: 'ABA', bytes: bytes.byteLength, sha256: digest(bytes), decoded: true, signalAborted: controller.signal.aborted,
    old, fresh, oldEffects: 0, freshEffects: 1, oldDOMVisible: false, realBrowserUnabortedRequest: false });
});

it('separately wires the real component: late old failure cannot notify or fail the new ABA scope', async () => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  const frame = { ...scope }, mismatch = vi.fn(), checked = vi.fn();
  let rejectOld!: (error: Error) => void, hold = false;
  const resource = vi.fn(({ request }: { request: Request }) => {
    if (hold) { hold = false; return new Promise<never>((_, reject) => { rejectOld = reject; }); }
    const url = new URL(request.url);
    return data({ access: { ...response, subject: frame.subject,
      view: url.searchParams.get('_view'), request: url.searchParams.get('_request') } });
  });
  function Controls() {
    return <input aria-label="Real component draft" disabled={!useSharedInteractionAdmission(frame)} />;
  }
  function Frame() {
    const current = useLoaderData<typeof frame>();
    return <SharedCourseBoundary {...current} checking="Checking" failure="Failed view" retry={<button>Retry view</button>}>
      <SharedCourseAccess {...current} action="/access" loading="Loading" failure="Failed access"
        retry={<button>Retry access</button>} onIdentityMismatch={mismatch}><Controls /></SharedCourseAccess>
    </SharedCourseBoundary>;
  }
  const snapshot = () => ({ ...frame, snapshot: crypto.randomUUID() });
  const router = createMemoryRouter([{ id: 'main', path: '/', loader: snapshot, element: <Frame /> },
    { path: '/access', loader: resource, shouldRevalidate: () => false }],
  { hydrationData: { loaderData: { main: snapshot() } } });
  window.addEventListener(SESSION_CHECK_EVENT, checked);
  try {
    render(<StrictMode><RouterProvider router={router} /></StrictMode>);
    const initial = await screen.findByLabelText('Real component draft');
    fireEvent.change(initial, { target: { value: 'Old draft' } });
    hold = true; fireEvent(window, new Event(SESSION_CHECK_EVENT));
    await waitFor(() => expect(resource).toHaveBeenCalledTimes(2));
    frame.subject = 'B'; await act(async () => { await router.revalidate(); });
    await waitFor(() => expect(screen.getByLabelText('Real component draft')).toBeEnabled());
    frame.subject = 'A'; await act(async () => { await router.revalidate(); });
    const fresh = screen.getByLabelText('Real component draft');
    await waitFor(() => expect(fresh).toBeEnabled());
    const calls = checked.mock.calls.length;
    await act(async () => { rejectOld(new Error('Old transport failed')); });
    expect(fresh).toBeEnabled(); expect(fresh).toHaveValue(''); expect(fresh).not.toBe(initial);
    expect(mismatch).not.toHaveBeenCalled(); expect(checked).toHaveBeenCalledTimes(calls);
    expect(screen.queryByText('Failed access')).not.toBeInTheDocument();
    observations.push({ case: 'component wiring, separate from Flight decode', oldFailureNotifications: 0, oldDraftRetained: false, newScopeEnabled: true });
  } finally {
    window.removeEventListener(SESSION_CHECK_EVENT, checked); router.dispose(); vi.restoreAllMocks();
  }
});

import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { useChatMessages } from '../useChatMessages';
import { chatAnswerText } from '@videoq/trpc/chat';
import { SharedInteractionIsland } from '../../rsc/SharedInteractionIsland';
import { SharedInteractionAdmission } from '../../rsc/shared-interaction-admission';
import { SESSION_CHECK_EVENT } from '../../lib/session-events';
import { observe, observations, records, reset, start, stop, origin, transport } from './chatOwnerBoundary.fixture';

vi.mock('@/lib/api', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  const fixture = await import('./chatOwnerBoundary.fixture');
  return { ...actual, apiClient: { async *chatStream(...args: Parameters<ReturnType<typeof actual.createApiClient>['chatStream']>) {
    const client = actual.createApiClient({ baseUrl: fixture.origin + '/api', fetchFn: fixture.transport });
    for await (const event of client.chatStream(...args)) {
      fixture.observe('schema-yield-to-consumer', { question: args[0].messages[0].content, type: event.type, signalAborted: args[1]?.aborted });
      yield event;
    }
  } } };
});
vi.mock('@/components/common/FeedbackProvider', () => ({ FeedbackProvider: ({ children }: { children: ReactNode }) => children }));
const sends: Promise<void>[] = [], results: unknown[] = [];
const scope = { slug: 'owner-boundary', courseId: 42, locale: 'ja' as const, subject: 'A' };
function Chat({ admitted }: { admitted: boolean }) {
  const state = useChatMessages({ conversationId: 'same-conversation-across-owner-lifetimes', courseId: 42, shareToken: scope.slug, admitted,
    onSend: () => observe('onSend'), onAnswer: () => observe('onAnswer') });
  return <div><input aria-label="draft" disabled={!admitted} value={state.input} onChange={e => state.setInput(e.target.value)} />
    <button disabled={!admitted} onClick={() => { sends.push(state.handleSend()); }}>Send</button>
    <output aria-label="messages">{JSON.stringify(state.messages.map(m => ({ text: m.role === 'user' ? m.content : chatAnswerText(m.answer), id: m.chatLogId })))}</output>
    <output aria-label="loading">{String(state.isLoading)}</output></div>;
}
function View() { return <SharedInteractionAdmission value={{ ...scope, ready: true }}><SharedInteractionIsland {...scope} loading={<p>Checking owner</p>} failure={<p>Unavailable</p>}>
  {admitted => <Chat admitted={admitted} />}
</SharedInteractionIsland></SharedInteractionAdmission>; }
const send = (text: string) => { fireEvent.change(screen.getByLabelText('draft'), { target: { value: text } }); fireEvent.click(screen.getByRole('button', { name: 'Send' })); };
const ready = async (index: number) => { await waitFor(() => expect(records[index]).toHaveProperty('ready', true)); };
beforeAll(start); afterAll(async () => {
  await stop();
  const output = process.env.VIDEOQ_CHAT_OWNER_OUTPUT;
  if (output) writeFileSync(output, JSON.stringify({ cases: results, limitations: ['controlled auth session, real SharedInteractionIsland owner gate', 'loopback HTTP synthetic API; no database commit or browser CI UI claim', 'real app abort retained; only test socket is noncooperative', 'schema yield facade preserves event order and values; production consumer unchanged'] }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
});
beforeEach(() => { reset(); sends.length = 0; globalThis.__setMockAuthSession({ user: { id: 'A' } }); });
it('fixture rejects an unmatched HTTP request before admitting an SSE response', async () => {
  const unexpectedResponse = vi.fn();
  const failed = new Promise((resolve, reject) => {
    const req = request(origin + '/api/chat/messages/stream', { method: 'POST' }, response => {
      unexpectedResponse(); response.resume(); reject(new Error('Unmatched request admitted'));
    });
    req.on('error', resolve);
    req.end(JSON.stringify({ messages: [{ content: 'unmatched' }] }));
  });
  await expect(failed).resolves.toMatchObject({ code: 'ECONNRESET' });
  expect(unexpectedResponse).not.toHaveBeenCalled();
  expect(records).toHaveLength(0);
  expect(observations.filter(o => o.event === 'http-body-offered')).toHaveLength(0);
  results.push({ name: 'fixture-unmatched-request', observations: [...observations], sseAdmitted: false });
});
it('fixture reader cancellation closes the held HTTP response without releasing a body', async () => {
  const controller = new AbortController();
  const response = await transport(origin + '/api/chat/messages/stream', { method: 'POST', signal: controller.signal,
    body: JSON.stringify({ messages: [{ content: 'cancel-cleanup' }] }) });
  await ready(0);
  const reader = response.body!.getReader();
  await reader.cancel();
  await waitFor(() => expect(observations).toContainEqual(expect.objectContaining({ event: 'http-response-closed', question: 'cancel-cleanup', finished: false })));
  expect(await reader.read()).toEqual({ done: true, value: undefined });
  expect(observations.filter(o => o.event === 'reader-cancel')).toHaveLength(1);
  expect(observations.filter(o => o.event === 'http-body-offered' || o.event === 'reader-network-bytes')).toHaveLength(0);
  expect(controller.signal.aborted).toBe(false);
  results.push({ name: 'fixture-reader-cancel', observations: [...observations], bodyOffered: 0, appSignalAborted: false });
});
it('normal owner applies split network SSE body and acknowledgment once', async () => {
  render(<View />); await waitFor(() => expect(screen.getByLabelText('draft')).toBeEnabled());
  send('正常質問'); await ready(0);
  await act(async () => { records[0].release(); await sends[0]; });
  expect(screen.getByLabelText('messages')).toHaveTextContent('正常回答-日本語');
  expect(screen.getByLabelText('messages')).toHaveTextContent('42');
  expect(observations.filter(o => o.event === 'schema-yield-to-consumer').map(o => o.type)).toEqual(['text_delta', 'done']);
  expect(observations.filter(o => o.event === 'onAnswer')).toHaveLength(1);
  expect(observations.filter(o => o.event === 'http-post')).toHaveLength(1);
  results.push({ name: 'normal', observations: [...observations], dom: screen.getByLabelText('messages').textContent });
});
it('actual owner mismatch disposes old scope before body delivery, rejects it, and permits a fresh same-owner scope', async () => {
  const check = () => observe('session-check-notification'); window.addEventListener(SESSION_CHECK_EVENT, check);
  try {
    const root = render(<View />); await waitFor(() => expect(screen.getByLabelText('draft')).toBeEnabled());
    send('旧質問sentinel'); await ready(0); const old = records[0];
    globalThis.__setMockAuthSession({ user: { id: 'B' } }); root.rerender(<View />);
    expect(screen.queryByLabelText('messages')).not.toBeInTheDocument(); expect(old.signal.aborted).toBe(true);
    observe('actual-owner-invalidated', { subject: 'B', expectedSubject: 'A', oldDom: 0 });
    globalThis.__setMockAuthSession({ user: { id: 'A' } }); root.rerender(<View />);
    await waitFor(() => expect(screen.getByLabelText('draft')).toBeEnabled());
    const before = screen.getByLabelText('messages').textContent;
    const notices = observations.filter(o => o.event === 'session-check-notification').length;
    await act(async () => { old.release(); await sends[0]; });
    expect(observations.filter(o => o.event === 'schema-yield-to-consumer' && o.question === '旧質問sentinel')).toEqual([expect.objectContaining({ type: 'text_delta', signalAborted: true })]);
    expect(screen.getByLabelText('messages').textContent).toBe(before);
    expect(screen.getByLabelText('draft')).toHaveValue('');
    expect(observations.filter(o => o.event === 'onAnswer')).toHaveLength(0);
    expect(observations.filter(o => o.event === 'session-check-notification')).toHaveLength(notices);
    expect(records).toHaveLength(1);
    observe('old-consumer-rejected', { oldStateDom: 0, oldOnAnswer: 0, additionalNotifications: 0, automaticResend: 0, serverDatabaseCommit: 'not exercised' });
    send('新質問'); await ready(1); await act(async () => { records[1].release(); await sends[1]; });
    expect(screen.getByLabelText('messages')).toHaveTextContent('正常回答-日本語');
    expect(screen.getByLabelText('messages')).not.toHaveTextContent('旧');
    expect(observations.filter(o => o.event === 'onAnswer')).toHaveLength(1);
    expect(observations.filter(o => o.event === 'http-post')).toHaveLength(2);
    results.push({ name: 'owner-A-B-A-late-body', observations: [...observations], dom: screen.getByLabelText('messages').textContent, actualServerCommit: 'not exercised', automaticResend: 0 });
  } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});

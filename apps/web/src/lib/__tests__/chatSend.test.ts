import { describe, expect, it, vi } from 'vitest';
import type { ChatStreamEvent } from '@videoq/domain/chat';
import { sendChatAnswer, type ChatSendDependencies } from '../../application/chat-send';

function fixture(events: ChatStreamEvent[]) {
  const order: string[] = [];
  const deps: ChatSendDependencies = {
    cancelled: () => false,
    started: () => { order.push('start'); },
    events: async function* () { yield* events; },
    present: event => { order.push(`present:${event.type}`); },
    stream: {
      handleEvent: event => { order.push(`stream:${event.type}`); },
      complete: vi.fn(async () => { order.push('drain'); }),
      abort: vi.fn(() => { order.push('abort'); }),
    },
    persisted: vi.fn(refresh => { order.push(`persisted:${refresh}`); }),
  };
  return { deps, order };
}
const done: ChatStreamEvent = { type: 'done' };

describe('chat send workflow', () => {
  it.each([false, true])('notifies persistence before the paint drain and refreshes only the paying account (shared=%s)', async shared => {
    const { deps, order } = fixture([done, { type: 'error', code: 'late', message: 'ignored' }]);
    await expect(sendChatAnswer(shared, deps)).resolves.toEqual({ status: 'done' });
    expect(order).toEqual(['start', 'present:done', 'stream:done', `persisted:${!shared}`, 'drain']);
  });
  it('ends on a semantic error without persisting or draining', async () => {
    const { deps, order } = fixture([{ type: 'error', code: 'busy', message: 'busy' }, done]);
    await expect(sendChatAnswer(false, deps)).resolves.toEqual({ status: 'error' });
    expect(order).toEqual(['start', 'present:error', 'stream:error']);
    expect(deps.persisted).not.toHaveBeenCalled();
  });
  it('reports cancellation instead of events or failures', async () => {
    const { deps, order } = fixture([done]);
    deps.cancelled = () => true;
    await expect(sendChatAnswer(false, deps)).resolves.toEqual({ status: 'cancelled' });
    expect(order).toEqual(['start']);
    deps.events = async function* () { yield* []; throw new Error('aborted'); };
    await expect(sendChatAnswer(false, deps)).resolves.toEqual({ status: 'cancelled' });
    expect(deps.stream.abort).not.toHaveBeenCalled();
  });
  it('reports cancellation when the stream ends after an abort', async () => {
    let aborted = false;
    const { deps } = fixture([]);
    deps.cancelled = () => aborted;
    deps.events = async function* () { yield { type: 'searching', search_id: 1, query: 'q' } as ChatStreamEvent; aborted = true; };
    await expect(sendChatAnswer(false, deps)).resolves.toEqual({ status: 'cancelled' });
  });
  it('aborts pending presentation before exposing a transport failure', async () => {
    const { deps, order } = fixture([]);
    const error = new Error('transport');
    deps.events = async function* () { yield* []; throw error; };
    await expect(sendChatAnswer(false, deps)).resolves.toEqual({ status: 'failed', error });
    expect(order).toEqual(['start', 'abort']);
  });
  it('reports an exhausted stream without a terminal event as truncated', async () => {
    const { deps, order } = fixture([{ type: 'text_delta', text: 'partial', segmentIndex: 0 } as ChatStreamEvent]);
    await expect(sendChatAnswer(false, deps)).resolves.toEqual({ status: 'truncated' });
    expect(order).toEqual(['start', 'present:text_delta', 'stream:text_delta', 'abort']);
    expect(deps.persisted).not.toHaveBeenCalled();
  });
});

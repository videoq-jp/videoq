import type { ChatStreamEvent } from '@videoq/domain/chat';

export interface ChatSendDependencies {
  cancelled(): boolean;
  started(): void;
  events(): AsyncIterable<ChatStreamEvent>;
  present(event: ChatStreamEvent): void;
  stream: {
    handleEvent(event: ChatStreamEvent): void;
    complete(): Promise<void>;
    abort(): void;
  };
  persisted(refreshAccount: boolean): void;
}

/**
 * How one send ended. Every caller must handle each case:
 * - `done`: the answer was saved and fully presented.
 * - `error`: the stream reported an error event (already presented by the stream).
 * - `cancelled`: the caller aborted the request; nothing more will be presented.
 * - `truncated`: the stream ended without `done` or `error`.
 * - `failed`: the transport threw before a terminal event.
 */
export type ChatSendOutcome =
  | { status: 'done' }
  | { status: 'error' }
  | { status: 'cancelled' }
  | { status: 'truncated' }
  | { status: 'failed'; error: unknown };

/** Transport and UI adapters supply events and effects; this owns send ordering. */
export async function sendChatAnswer(shared: boolean, deps: ChatSendDependencies): Promise<ChatSendOutcome> {
  try {
    deps.started();
    for await (const event of deps.events()) {
      if (deps.cancelled()) return { status: 'cancelled' };
      deps.present(event);
      deps.stream.handleEvent(event);
      if (event.type === 'error') return { status: 'error' };
      if (event.type === 'done') {
        // Shared answers spend the owner's quota, not the visitor's account.
        deps.persisted(!shared);
        await deps.stream.complete();
        return { status: 'done' };
      }
    }
    if (deps.cancelled()) return { status: 'cancelled' };
    // An exhausted stream without a terminal event must not look complete.
    deps.stream.abort();
    return { status: 'truncated' };
  } catch (error) {
    if (deps.cancelled()) return { status: 'cancelled' };
    deps.stream.abort();
    return { status: 'failed', error };
  }
}

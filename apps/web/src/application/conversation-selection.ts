import { isStoredConversations, isConversationId } from './conversation-metadata';
export type ConversationSelection = { id: string; restore: boolean };
export type StoredConversations = { selected: ConversationSelection; knownIds: string[] };

/** Restore identity metadata only; stored message bodies never enter chat state. */
export function restoreConversationSelection(data: unknown, newId: () => string): StoredConversations {
  if (isStoredConversations(data)) {
    return { selected: { id: data.selected.id, restore: data.selected.restore },
      knownIds: data.knownIds.filter((id): id is string => isConversationId(id)).slice(0, 100) };
  }
  return { selected: { id: newId(), restore: false }, knownIds: [] };
}

/** Persist recovery intent before streaming without replacing the live draft. */
export function rememberConversation(id: string, knownIds: readonly string[]): StoredConversations {
  return { selected: { id, restore: true }, knownIds: [id, ...knownIds.filter(value => value !== id)].slice(0, 100) };
}

export function forgetConversation(
  current: StoredConversations, id: string, newId: () => string,
): StoredConversations {
  return { knownIds: current.knownIds.filter(value => value !== id),
    selected: current.selected.id === id ? { id: newId(), restore: false } : current.selected };
}

/** Keep persisted selection isolated by identity, course and private/shared route. */
export function conversationStorageKey(identity: string, courseId?: number, shareToken?: string) {
  const scope = JSON.stringify([identity, courseId, shareToken]);
  return `videoq:conversations:${shareToken ? 'v2' : 'v1'}:${scope}`;
}

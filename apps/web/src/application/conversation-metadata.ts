import type { ConversationSelection } from './conversation-selection';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isConversationId(id: unknown): id is string { return typeof id === 'string' && UUID.test(id); }
/** Identity metadata only. This validation never authorizes reading a conversation. */
export function isStoredConversations(data: unknown): data is { selected: ConversationSelection; knownIds: unknown[] } {
  return !!(data && typeof data === 'object' && 'selected' in data && 'knownIds' in data
    && Array.isArray(data.knownIds) && data.selected && typeof data.selected === 'object'
    && 'id' in data.selected && isConversationId(data.selected.id)
    && 'restore' in data.selected && typeof data.selected.restore === 'boolean');
}

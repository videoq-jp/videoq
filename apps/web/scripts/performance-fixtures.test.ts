import { describe, expect, it } from 'vitest';
import { outputSchemas } from '@videoq/trpc/outputs';
import { chatStreamEventSchema } from '@videoq/trpc/chat';
import { fixtureProcedure, fixtureStreamEvents } from './performance-fixtures.mjs';

describe('performance fixtures use real output contracts', () => {
  const procedures = [
    'account.me', 'billing.plans', 'videos.list', 'videos.statusCounts', 'videos.get', 'courses.list',
    'courses.get', 'courses.shared', 'tags.list', 'admin.listUsers', 'chat.history', 'chat.analytics',
    'chat.conversations', 'chat.conversation', 'chat.feedback', 'qa.list', 'videos.requestUpload',
    'videos.confirmUpload', 'videos.abortUpload',
  ] as const;
  for (const name of procedures) {
    it(name, () => expect(outputSchemas[name].safeParse(fixtureProcedure(name)).success).toBe(true));
  }
  it('stream events', () => {
    for (const event of fixtureStreamEvents) expect(chatStreamEventSchema.safeParse(event).success).toBe(true);
  });
});

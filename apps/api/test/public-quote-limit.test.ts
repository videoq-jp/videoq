import { describe, expect, it } from 'vitest';
import {
  PUBLIC_QUOTE_MAX_CODE_POINTS, PUBLIC_QUOTE_MAX_EXCERPTS, createPublicQuoteLimiter, limitPublicAnswer, truncatePublicQuote,
} from '@videoq/domain/public-course';
import { createConversationService } from '../src/features/chat/conversation-service';

describe('public quotation limits (#2196 B1)', () => {
  it('uses the documented values', () => {
    expect(PUBLIC_QUOTE_MAX_CODE_POINTS).toBe(200);
    expect(PUBLIC_QUOTE_MAX_EXCERPTS).toBe(5);
  });

  it('counts code points at the 200 boundary', () => {
    expect(truncatePublicQuote('あ'.repeat(200))).toEqual({ text: 'あ'.repeat(200), truncated: false });
    expect(truncatePublicQuote('あ'.repeat(201))).toEqual({ text: `${'あ'.repeat(200)}…`, truncated: true });
    // A surrogate pair counts once and is never split.
    const emoji = '😀'.repeat(200);
    expect(emoji.length).toBe(400);
    expect(truncatePublicQuote(emoji)).toEqual({ text: emoji, truncated: false });
    const cut = truncatePublicQuote(`${'😀'.repeat(199)}𠮷😀`);
    expect(cut.truncated).toBe(true);
    expect(Array.from(cut.text)).toEqual([...Array(199).fill('😀'), '𠮷', '…']);
  });

  it('keeps the first five cited sources of an answer', () => {
    const sources = [1, 2, 3, 4, 5, 6].map(id => ({ id, video_id: id, title: 'x'.repeat(300), start_time: null, end_time: null }));
    const limited = limitPublicAnswer({ segments: [{ text: 'a', sourceIds: [6, 5, 4] }, { text: 'b', sourceIds: [3, 2, 1] }], sources });
    expect(limited.sources.map(s => s.id)).toEqual([2, 3, 4, 5, 6]);
    expect(limited.segments.map(s => s.sourceIds)).toEqual([[6, 5, 4], [3, 2]]);
    expect(Array.from(limited.sources[0].title)).toHaveLength(201);
    expect(limited.segments[0].text).toBe('a');
  });

  it('filters a stream to five sources and leaves other events alone', () => {
    const limit = createPublicQuoteLimiter();
    const out = [1, 2, 3, 4, 5, 6].map(sourceId => limit({ type: 'citation', segmentIndex: 0, sourceId }));
    expect(out.filter(Boolean)).toHaveLength(5);
    expect(limit({ type: 'citation', segmentIndex: 1, sourceId: 3 })).not.toBeNull();
    expect(limit({ type: 'source', source: { id: 6, title: 't' } })).toBeNull();
    const text = { type: 'text', segmentIndex: 0, text: 'x'.repeat(500) };
    expect(limit(text)).toBe(text);
  });

  it('limits redisplayed public conversations only', async () => {
    const answer = { segments: [{ text: 'a', sourceIds: [1, 2, 3, 4, 5, 6] }], sources: [1, 2, 3, 4, 5, 6].map(id => ({ id, video_id: id, title: 't', start_time: null, end_time: null })) };
    const service = createConversationService({
      conversations: { detail: async () => ({ id: 'c', turns: [{ chatLogId: null, question: 'q', answer, createdAt: 'now' }] }) } as never,
      courseContext: async () => ({ id: 7, userId: 'owner' }) as never,
      feedbackToken: async () => 'token',
    });
    const detail = async (shareSlug: string | null) => service.getConversation(
      { ownerUserId: 'owner', actorUserId: null, courseId: 7, shareSlug }, { conversationId: 'c' } as never);
    const pub = await detail('public:intro-ai') as { turns: Array<{ answer: typeof answer }> };
    expect(pub.turns[0].answer.sources).toHaveLength(5);
    const share = await detail('linear-algebra') as { turns: Array<{ answer: typeof answer }> };
    expect(share.turns[0].answer.sources).toHaveLength(6);
  });
});

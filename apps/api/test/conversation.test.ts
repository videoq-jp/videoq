// Initial retrieval is integrated in initial-scene-search.test.ts; these tests isolate the subsequent ReAct loop.
vi.mock("../src/lib/initial-scene-search", () => ({ retrieveInitialScenes: async () => [] }));
import { afterEach, expect, it, vi } from 'vitest';
import { MemorySaver, StateGraph, StateSchema, MessagesValue, START, END } from '@langchain/langgraph';
import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { z } from 'zod';
import { ConversationCommitError } from '../src/features/chat/conversation';
import { createAgent } from 'langchain';
import { runRag, streamRag, type RagParams, type RagResult } from '../src/features/chat/rag';
import { createChatModel } from '../src/lib/chat-model';
import { openSceneSearch } from '../src/repositories/vector-repository';
import { conversationThreadId } from '../src/repositories/conversation-repository';
import { AnswerCostLedger } from '../src/lib/answer-cost-ledger';
import { chatCompletionResponse } from './helpers/chat-completion-response';
import { stalledChatResponse } from './helpers/stalled-chat-response';
import { requestBodyText } from './helpers/request-body';
import type { Bindings } from '../src/types/bindings';

vi.mock('../src/repositories/vector-repository', () => ({ openSceneSearch: vi.fn() }));

const ENV = { OPENAI_API_KEY: 'test', OPENAI_BASE_URL: 'https://llm.test/v1' } as Bindings;
const PARAMS: RagParams = { ownerUserId: 'owner', videoIds: null, locale: 'en', messages: [] };
const ANSWER = { segments: [{ text: 'A course must be selected to retrieve evidence.', sourceIds: [] }] };
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function stubModel() {
  const requests: Array<{ messages: Array<{ role: string; content: string }>; stream?: boolean; response_format?: unknown; max_tokens?: number; max_completion_tokens?: number }> = [];
  vi.stubGlobal('fetch', (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(requestBodyText(init.body));
    requests.push(body);
    return Promise.resolve(chatCompletionResponse({ choices: [{ finish_reason: 'stop', message: {
      role: 'assistant', content: !body.response_format
        ? 'The user is studying the dot product. Keep examples about perpendicular vectors.' : JSON.stringify(ANSWER),
    } }] }, !!body.stream, crypto.randomUUID()));
  });
  return requests;
}
const memory = (saver: MemorySaver, threadId = 'chat', checkpointId: string | null = null) => ({ saver, threadId, checkpointId });
const params = (question: string, state: ReturnType<typeof memory>, extra = {}) => ({
  ...PARAMS, ...extra, messages: [{ role: 'user', content: question }], memory: state,
});
async function seed(saver: MemorySaver, threadId = 'chat') {
  const messages = Array.from({ length: 12 }, (_, index) => [
    new HumanMessage(`Dot product question ${index}: ${'old context '.repeat(150)}`),
    new AIMessage(`Old explanation ${index}: ${'answer '.repeat(150)}`),
  ]).flat();
  const agent = createAgent({ model: createChatModel(ENV, { maxTokens: 1024, timeoutMs: 1000 }), checkpointer: saver });
  const config = await agent.graph.updateState({ configurable: { thread_id: threadId } }, { messages });
  return { checkpointId: config.configurable!.checkpoint_id as string, messages };
}

it('isolates threads by actor, course, share route and conversation ID', async () => {
  const scope = { ownerUserId: 'owner', actorUserId: 'alice', courseId: 1, shareSlug: null };
  const id = crypto.randomUUID();
  const hashes = await Promise.all([
    conversationThreadId(scope, id), conversationThreadId({ ...scope, actorUserId: 'bob' }, id),
    conversationThreadId({ ...scope, courseId: 2 }, id),
    conversationThreadId({ ...scope, actorUserId: null, shareSlug: 'share', visitorSessionId: 'visitor-a' }, id),
    conversationThreadId(scope, crypto.randomUUID()),
  ]);
  expect(new Set(hashes).size).toBe(5);
  expect(await conversationThreadId(scope, id)).toBe(hashes[0]);
});

it.each([false, true])('resumes native agent messages without reconstructing the conversation (stream=%s)', async streaming => {
  const requests = stubModel();
  const saver = new MemorySaver();
  const first = await runRag(ENV, params('first', memory(saver)));
  const next = params('follow-up', memory(saver, 'chat', first.checkpointId));
  if (streaming) {
    const chunks = [];
    for await (const chunk of streamRag(ENV, next)) chunks.push(chunk);
    expect(chunks.some(chunk => 'part' in chunk)).toBe(true);
    expect(chunks.filter(chunk => 'generationProgress' in chunk)).toEqual([
      { generationProgress: { type: 'generation_progress', phase: 'answering' } },
    ]);
    expect(chunks.at(-1)).toHaveProperty('final.checkpointId');
  } else await runRag(ENV, next);
  expect(requests.at(-1)?.messages).toEqual(expect.arrayContaining([
    expect.objectContaining({ role: 'user', content: 'first' }),
    expect.objectContaining({ role: 'assistant', content: JSON.stringify(ANSWER) }),
    expect.objectContaining({ role: 'user', content: 'follow-up' }),
  ]));
  await runRag(ENV, params('different', memory(saver, 'other')));
  expect(requests.at(-1)?.messages.some(message => message.content === 'first')).toBe(false);
});

it.each([false, true])('persists real middleware compaction directly in agent state (stream=%s)', async streaming => {
  const requests = stubModel();
  const saver = new MemorySaver();
  const { checkpointId, messages } = await seed(saver);
  const costLedger = new AnswerCostLedger();
  const question = 'Can you give another perpendicular-vector example?';
  const input = params(question, memory(saver, 'chat', checkpointId), { costLedger });
  let result;
  if (streaming) {
    const chunks = [];
    for await (const chunk of streamRag(ENV, input)) chunks.push(chunk);
    expect(JSON.stringify(chunks)).not.toContain('The user is studying the dot product');
    expect(chunks).toContainEqual({ generationProgress: { type: 'generation_progress', phase: 'summarizing' } });
    expect(chunks).toContainEqual({ generationProgress: { type: 'generation_progress', phase: 'answering' } });
    result = chunks.findLast(chunk => 'final' in chunk)!.final;
  } else result = await runRag(ENV, input);
  const summaries = () => requests.filter(request => !request.response_format);
  expect(summaries().length).toBeGreaterThan(0);
  expect(summaries()[0]).not.toHaveProperty('max_tokens');
  expect(summaries()[0]).not.toHaveProperty('max_completion_tokens');
  expect(costLedger.calls.some(call => call.kind === 'conversation_summary' && call.status === 'completed')).toBe(true);
  const persisted = await saver.get({ configurable: { thread_id: 'chat', checkpoint_id: result.checkpointId } });
  const state = persisted!.channel_values.messages as Array<{ text: string }>;
  expect(state.length).toBeLessThan(messages.length + 2);
  expect(state[0].text).toContain('The user is studying the dot product');
  expect(state.slice(1, -2).map(message => message.text)).toEqual(messages.slice(-19).map(message => message.text));
  expect(state.at(-2)!.text).toBe(question);
  expect(state.at(-1)!.text).toBe(JSON.stringify(ANSWER));
  expect(summaries()).toHaveLength(1);
  const count = summaries().length;
  await runRag(ENV, params('Explain that again', memory(saver, 'chat', result.checkpointId)));
  expect(summaries()).toHaveLength(count);
  expect(requests.at(-1)?.messages.some(message => message.content.includes('The user is studying the dot product'))).toBe(true);
  const parent = await saver.get({ configurable: { thread_id: 'chat', checkpoint_id: checkpointId } });
  expect((parent!.channel_values.messages as HumanMessage[]).map(message => message.text)).toEqual(messages.map(message => message.text));
});

it('rejects a missing committed checkpoint before calling the model', async () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  await expect(runRag(ENV, params('follow-up', memory(new MemorySaver(), 'known', 'missing'))))
    .rejects.toThrow('committed conversation checkpoint is unavailable');
  expect(fetch).not.toHaveBeenCalled();
});

it('ignores an uncommitted first answer and its state on the next request', async () => {
  const requests = stubModel();
  const saver = new MemorySaver();
  await runRag(ENV, params('invisible answer', memory(saver)));
  await runRag(ENV, params('new question', memory(saver)));
  expect(requests.at(-1)?.messages.filter(message => message.role === 'user').map(message => message.content)).toEqual(['new question']);
  const checkpoint = await saver.get({ configurable: { thread_id: 'chat' } });
  expect(JSON.stringify(checkpoint!.channel_values.messages)).not.toContain('invisible answer');
});

it('cancels native agent streaming when the consumer stops reading', async () => {
  let upstream: AbortSignal | undefined;
  vi.stubGlobal('fetch', (_url: unknown, init: RequestInit) => {
    upstream = init.signal!;
    return Promise.resolve(stalledChatResponse(upstream, () => {}, true, '{"segments":[{"text":"First'));
  });
  const stream = streamRag(ENV, params('question', memory(new MemorySaver())));
  expect((await stream.next()).value).toEqual({ generationProgress: { type: 'generation_progress', phase: 'answering' } });
  expect((await stream.next()).value).toHaveProperty('part');
  await expect(stream.return(undefined)).resolves.toHaveProperty('done', true);
  expect(upstream?.aborted).toBe(true);
});


it.each([false, true])('retains native tool history and stable citations across answers and compaction (stream=%s)', async streaming => {
  const saver = new MemorySaver();
  const queries: string[] = [];
  vi.mocked(openSceneSearch).mockImplementation(async () => ({
    search: async query => {
      queries.push(query);
      return [{ videoId: query === 'first' ? 60 : 61, videoTitle: query,
        startTime: '00:01:00', endTime: '00:01:30', content: `Evidence for ${query}` }];
    }, close: async () => {},
  }));
  const requests: Array<{ messages: Array<{ role: string; content: unknown }>; response_format?: unknown }> = [];
  let call = 0;
  vi.stubGlobal('fetch', (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(requestBodyText(init.body)); requests.push(body);
    if (!body.response_format) return Promise.resolve(chatCompletionResponse({ choices: [{ finish_reason: 'stop',
      message: { role: 'assistant', content: 'Evidence for first is sourceId 1; evidence for second is sourceId 2.' },
    }] }, false));
    const turn = ++call;
    const query = turn === 1 ? 'first' : turn === 4 ? 'second' : undefined;
    const message = query ? { role: 'assistant', content: null, tool_calls: [{ id: `tool_${turn}`, type: 'function' as const,
      function: { name: 'search_scenes', arguments: JSON.stringify({ query, video_ids: null }) } }] }
      : { role: 'assistant', content: JSON.stringify({ segments: [{ text: 'Grounded answer.', sourceIds: turn === 2 ? [1] : turn === 5 ? [2] : [] }] }) };
    return Promise.resolve(chatCompletionResponse({ choices: [{ finish_reason: query ? 'tool_calls' : 'stop', message }] }, !!body.stream, crypto.randomUUID()));
  });
  let checkpointId: string | null = null;
  const execute = async (question: string, videoIds = [60, 61]) => {
    const input = { ...params(question, memory(saver, 'sources', checkpointId)), videoIds };
    let result: RagResult | undefined;
    if (streaming) {
      const chunks = [];
      for await (const chunk of streamRag(ENV, input)) { chunks.push(chunk); if ('final' in chunk) result = chunk.final; }
      expect(chunks.filter(chunk => 'source' in chunk).map(chunk => chunk.source)).toEqual(result!.answer.sources);
    } else result = await runRag(ENV, input);
    checkpointId = result!.checkpointId!;
    return result!;
  };
  const first = await execute('Find first');
  expect(first.answer.sources).toEqual([expect.objectContaining({ id: 1, video_id: 60 })]);
  const followup = await execute('Explain that again');
  expect(queries).toEqual(['first']);
  expect(followup.answer.segments[0].sourceIds).toEqual([]);
  expect(followup.answer.sources).toEqual([]);
  expect(JSON.stringify(requests.at(-1)?.messages)).toContain('Evidence for first');
  const next = await execute('Find second');
  expect(queries).toEqual(['first', 'second']);
  expect(next.answer.sources).toEqual([expect.objectContaining({ id: 2, video_id: 61 })]);
  expect(next.answer.segments[0].sourceIds).toEqual([2]);
  const snapshot = await saver.get({ configurable: { thread_id: 'sources', checkpoint_id: checkpointId } });
  expect((snapshot!.channel_values.messages as HumanMessage[]).filter(message => message.type === 'tool')).toHaveLength(2);
  // Continue across multiple agent instances.
  for (let i = 0; i < 6; i++) await execute(`Follow-up ${i}`);
  // A large new question triggers official history summarization.
  const compacted = await execute('More detail '.repeat(4000));
  expect(requests.some(request => !request.response_format)).toBe(true);
  expect(compacted.answer.sources).toEqual([]);
  const compactedState = await saver.get({ configurable: { thread_id: 'sources', checkpoint_id: checkpointId } });
  expect(compactedState!.channel_values.evidenceSources).toHaveLength(2);
  // Sources removed from the current authorized video set cannot be cited;
  // their IDs are reserved, never reassigned to another video.
  const narrowed = await execute('Only the second video is available', [61]);
  expect(narrowed.answer.sources).toEqual([]);
  expect(narrowed.answer.segments[0].sourceIds).toEqual([]);
  checkpointId = null;
  const fresh = await execute('Retry without any committed answer');
  expect(fresh.answer.sources).toEqual([]);
  expect(fresh.answer.segments[0].sourceIds).toEqual([]);
  expect(JSON.stringify(requests.at(-1)?.messages)).not.toContain('Evidence for first');
});


it('reads an existing parent-graph checkpoint without a migration or history rewrite', async () => {
  const requests = stubModel();
  const saver = new MemorySaver();
  // Legacy graph exists only as a fixture; production no longer creates it.
  const legacy = new StateGraph(new StateSchema({ messages: MessagesValue, question: z.string() }))
    .addNode('answer', state => ({ messages: [new HumanMessage(state.question), new AIMessage('Legacy plain answer')] }))
    .addEdge(START, 'answer').addEdge('answer', END).compile({ checkpointer: saver });
  await legacy.invoke({ question: 'Legacy question' }, { configurable: { thread_id: 'legacy' }, durability: 'exit' });
  const checkpointId = (await saver.getTuple({ configurable: { thread_id: 'legacy' } }))!.config.configurable!.checkpoint_id as string;
  await runRag(ENV, params('Continue', memory(saver, 'legacy', checkpointId)));
  expect(requests.at(-1)?.messages).toEqual(expect.arrayContaining([
    expect.objectContaining({ role: 'user', content: 'Legacy question' }),
    expect.objectContaining({ role: 'assistant', content: 'Legacy plain answer' }),
    expect.objectContaining({ role: 'user', content: 'Continue' }),
  ]));
});

it('keeps the committed state when an asynchronous checkpoint write fails', async () => {
  stubModel();
  const saver = new MemorySaver();
  const first = await runRag(ENV, params('Committed', memory(saver)));
  const put = vi.spyOn(saver, 'put').mockRejectedValue(new Error('checkpoint database unavailable'));
  await expect(runRag(ENV, params('Not committed', memory(saver, 'chat', first.checkpointId))))
    .rejects.toBeInstanceOf(ConversationCommitError);
  put.mockRestore();
  const committed = await saver.get({ configurable: { thread_id: 'chat', checkpoint_id: first.checkpointId } });
  expect(JSON.stringify(committed!.channel_values.messages)).not.toContain('Not committed');
});


it('reports conversation organization while the summary model is still pending', async () => {
  const saver = new MemorySaver();
  const { checkpointId } = await seed(saver);
  const summary = Promise.withResolvers<Response>();
  vi.stubGlobal('fetch', (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(requestBodyText(init.body));
    if (!body.response_format) return summary.promise;
    return Promise.resolve(chatCompletionResponse({ choices: [{ finish_reason: 'stop', message: {
      role: 'assistant', content: JSON.stringify(ANSWER),
    } }] }, !!body.stream));
  });
  const stream = streamRag(ENV, params('Explain', memory(saver, 'chat', checkpointId)));
  try {
    expect((await stream.next()).value).toEqual({
      generationProgress: { type: 'generation_progress', phase: 'summarizing' },
    });
  } finally {
    summary.resolve(chatCompletionResponse({ choices: [{ finish_reason: 'stop', message: {
      role: 'assistant', content: 'The user is studying vectors.',
    } }] }, false));
    await stream.return();
  }
});


it.each([false, true])('keeps short conversations verbatim without summary calls (stream=%s)', async streaming => {
  const requests = stubModel();
  const saver = new MemorySaver();
  let checkpointId: string | null = null;
  for (let turn = 0; turn < 12; turn++) {
    const input = params(`Question ${turn}`, memory(saver, 'short', checkpointId));
    let result: RagResult | undefined;
    if (streaming) {
      for await (const chunk of streamRag(ENV, input)) if ('final' in chunk) result = chunk.final;
    } else result = await runRag(ENV, input);
    checkpointId = result!.checkpointId!;
  }
  expect(requests.filter(request => !request.response_format)).toHaveLength(0);
  const saved = await saver.get({ configurable: { thread_id: 'short', checkpoint_id: checkpointId } });
  expect(saved!.channel_values.messages).toHaveLength(24);
  expect(JSON.stringify(requests.at(-1)!.messages)).toContain('Question 0');
});

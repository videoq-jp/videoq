import { appendFileSync, readFileSync } from 'node:fs';
import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import { MemorySaver } from '@langchain/langgraph';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestBodyText } from './helpers/request-body';
import { chatCompletionResponse } from './helpers/chat-completion-response';
import type { Bindings } from '../src/types/bindings';

const fixture = vi.hoisted(() => ({ search: vi.fn(), course: vi.fn() }));
vi.mock('../src/repositories/vector-repository', () => ({ openSceneSearch: async () => ({ search: fixture.search, close: async () => {} }) }));
vi.mock('../src/repositories/course-repository', () => ({ getCourseInfo: fixture.course }));
// Additional subtitle/navigation requests use the same frozen evidence as
// search; never fall through to a real database in this isolated replay.
vi.mock('../src/repositories/video-evidence-repository', () => ({ getVideoEvidence: async (
  _env: unknown, scope: { videoIds: readonly number[] }, id: number,
) => {
  if (!scope.videoIds.includes(id)) return null;
  const hits = await fixture.search.mock.results[0]?.value ?? [];
  const scenes = hits.filter((hit: any) => hit.videoId === id);
  if (!scenes.length) return null;
  const timestamp = (value: string) => value.includes('.') ? value.replace('.', ',') : `${value},000`;
  return { id, title: scenes[0].videoTitle, sourceType: 'uploaded', fileKey: 'replay', transcriptTooLarge: false,
    transcript: scenes.map((hit: any, index: number) => `${index + 1}\n${timestamp(hit.startTime)} --> ${timestamp(hit.endTime)}\n${hit.content}`).join('\n\n') };
} }));
const { runRag, streamRag } = await import('../src/features/chat/rag');
const fetchProvider = globalThis.fetch;
afterEach(() => vi.unstubAllGlobals());

// Opt-in only: raw production conversations and credentials stay outside git.
// Replays the history before the last question and its real search hits; live
// mode fixes only search I/O, while actual model planning/answer generation run.
describe.skipIf(!process.env.SEARCH_PLANNING_INCIDENT)('production search-planning incident replay', () => {
  it.each([false, true])('replays the latest question without planner tools (stream=%s)', async stream => {
    const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
    const rows = read(process.env.SEARCH_PLANNING_INCIDENT!);
    const checkpoint = JSON.parse(rows[0].results[0].payload);
    const all = checkpoint.channel_values.messages;
    const lastHuman = all.findLastIndex((message: any) => message.id.at(-1) === 'HumanMessage');
    const question = all[lastHuman].kwargs.content;
    const searchMessage = all.slice(lastHuman).find((message: any) => message.id.at(-1) === 'ToolMessage'
      && message.kwargs.tool_call_id.startsWith('initial_search_'));
    const hits = searchMessage.kwargs.content.split('\n\n').map((text: string) => {
      const hit = JSON.parse(text);
      return { videoId: hit.videoId, videoTitle: hit.title, startTime: hit.startTime, endTime: hit.endTime, content: hit.text };
    });
    fixture.search.mockReset().mockResolvedValue(hits);
    fixture.course.mockReset();
    const constructors: Record<string, typeof AIMessage | typeof HumanMessage | typeof ToolMessage | typeof SystemMessage> = {
      AIMessage, HumanMessage, ToolMessage, SystemMessage,
    };
    const messages = all.slice(0, lastHuman).map((message: any) => new constructors[message.id.at(-1)](message.kwargs));
    const saver = new MemorySaver();
    const threadId = `planning-incident-${stream}`;
    await saver.put({ configurable: { thread_id: threadId } }, { ...checkpoint,
      channel_values: { ...checkpoint.channel_values, messages, structuredResponse: undefined },
    }, { source: 'update', step: 0, parents: {} }, {});
    const liveConfig = process.env.SEARCH_PLANNING_LIVE_CONFIG ? read(process.env.SEARCH_PLANNING_LIVE_CONFIG) : null;
    const token = liveConfig ? readFileSync(liveConfig.wranglerAuthFile, 'utf8').match(/oauth_token\s*=\s*"([^"]+)"/)![1] : '';
    const requests: any[] = [];
    vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
      const body = JSON.parse(requestBodyText(init.body));
      requests.push(body);
      if (liveConfig) return fetchProvider(`https://api.cloudflare.com/client/v4/accounts/${liveConfig.accountId}/ai/v1/chat/completions`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: init.signal,
      });
      const planning = body.response_format?.json_schema?.schema?.properties?.requested_video !== undefined;
      const content = planning
        ? { needs_course_info: false, requested_video: null, query: 'GPT Generative Pre-trained Transformer 生成AI 大規模言語モデル LLM', video_ids: null }
        : { segments: [{ text: 'GPT explanation', sourceIds: [checkpoint.channel_values.evidenceSources.find((source: any) => source.video_id === hits[0].videoId && source.start_time === hits[0].startTime).id] }] };
      return chatCompletionResponse({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(content) } }] }, body.stream);
    });
    const runtimeEnv = { LLM_API_KEY: 'fixture', LLM_BASE_URL: 'https://fixture.invalid/v1',
      LLM_SEPARATE_TOOL_SCHEMA: 'true', LLM_MODEL: '@cf/google/gemma-4-26b-a4b-it', LLM_MAX_TOKENS: '4096', VIDEO_VISUAL_ENABLED: 'false' } as unknown as Bindings;
    const videoIds = process.env.SEARCH_PLANNING_VIDEOS ? read(process.env.SEARCH_PLANNING_VIDEOS).result[0].results.map((video: any) => video.id)
      : [...new Set<number>(checkpoint.channel_values.evidenceSources.map((source: any) => source.video_id))];
    const params = { ownerUserId: 'incident-owner', courseId: 51, videoIds,
      locale: 'ja', messages: [{ role: 'user', content: question }], memory: { saver, threadId, checkpointId: checkpoint.id } };
    const chunks: any[] = [];
    const start = Date.now();
    let result;
    if (stream) {
      for await (const chunk of streamRag(runtimeEnv, params)) chunks.push(chunk);
      result = chunks.find(chunk => chunk.final)?.final;
    } else result = await runRag(runtimeEnv, params);
    const planning = requests.filter(request => request.messages?.some((message: any) => message.role === 'system' && typeof message.content === 'string' && message.content.includes('Prepare a subtitle search')));
    expect(planning).toHaveLength(1);
    expect(planning[0].tools ?? []).toEqual([]);
    expect(fixture.course).not.toHaveBeenCalled();
    expect(fixture.search).toHaveBeenCalled();
    expect(fixture.search.mock.calls[0][1]).toBeUndefined();
    expect(result.answer.segments.some((segment: any) => segment.sourceIds.length)).toBe(true);
    expect(chunks.filter(chunk => chunk.toolProgress?.status === 'error')).toEqual([]);
    const report = JSON.stringify({ live: !!liveConfig, stream, planningCalls: planning.length, totalModelCalls: requests.length,
      searchCalls: fixture.search.mock.calls.length, metadataCalls: fixture.course.mock.calls.length, plannerToolRequests: planning.filter(request => request.tools?.length).length,
      toolErrorEvents: chunks.filter(chunk => chunk.toolProgress?.status === 'error').length, durationMs: Date.now() - start });
    console.log(report);
    if (process.env.SEARCH_PLANNING_REPORT) appendFileSync(process.env.SEARCH_PLANNING_REPORT, report + '\n', { mode: 0o600 });
  }, 180_000);
});

it.skipIf(!process.env.SEARCH_PLANNING_LIVE_CONFIG).each(['quoted titles', 'semantic selection'])('selects multiple videos with the real model: %s', async mode => {
  const config = JSON.parse(readFileSync(process.env.SEARCH_PLANNING_LIVE_CONFIG!, 'utf8'));
  const token = readFileSync(config.wranglerAuthFile, 'utf8').match(/oauth_token\s*=\s*"([^"]+)"/)![1];
  const requests: any[] = [];
  vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(requestBodyText(init.body));
    requests.push(body);
    // Isolate the catalog-selection protocol in the second case; the first
    // case and incident replay use the real initial intent model as well.
    if (mode === 'semantic selection' && body.response_format?.json_schema?.name === 'videoq_search_plan') {
      return chatCompletionResponse({ choices: [{ finish_reason: 'stop', message: { role: 'assistant',
        content: JSON.stringify({ needs_course_info: false, requested_video: 'TypeScriptとLeNetの動画', query: 'TypeScript LeNet 比較', video_ids: null }),
      } }] }, false);
    }
    return fetchProvider(`https://api.cloudflare.com/client/v4/accounts/${config.accountId}/ai/v1/chat/completions`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: init.signal,
    });
  });
  fixture.course.mockReset().mockResolvedValue({ name: 'Selection fixture', description: '', video_count: 2,
    videos: [
      { id: 60, title: 'TypeScript', description: '', order: 0, status: 'completed' },
      { id: 61, title: 'CNN LeNet', description: '', order: 1, status: 'completed' },
    ],
  });
  fixture.search.mockReset().mockResolvedValue([
    { videoId: 60, videoTitle: 'TypeScript', startTime: '00:00:00', endTime: '00:01:00', content: 'TypeScript adds static types to JavaScript.' },
    { videoId: 61, videoTitle: 'CNN LeNet', startTime: '00:00:00', endTime: '00:01:00', content: 'LeNet is a convolutional neural network for recognizing handwritten digits.' },
  ]);
  const runtimeEnv = { LLM_API_KEY: 'fixture', LLM_BASE_URL: 'https://fixture.invalid/v1', LLM_SEPARATE_TOOL_SCHEMA: 'true',
    LLM_MODEL: '@cf/google/gemma-4-26b-a4b-it', LLM_MAX_TOKENS: '4096', VIDEO_VISUAL_ENABLED: 'false' } as unknown as Bindings;
  const result = await runRag(runtimeEnv, { ownerUserId: 'incident-owner', courseId: 51, videoIds: [60, 61], locale: 'ja',
    messages: [{ role: 'user', content: mode === 'quoted titles'
      ? '「TypeScript」と「CNN LeNet」の2本の動画を比較してください。'
      : 'TypeScriptとLeNetについての2本の動画を比較してください。' }],
  });
  const planning = requests.filter(request => ['videoq_search_plan', 'videoq_video_selection'].includes(request.response_format?.json_schema?.name));
  expect(planning).toHaveLength(mode === 'quoted titles' ? 1 : 2);
  for (const request of planning) expect(request.tools ?? []).toEqual([]);
  expect(fixture.course).toHaveBeenCalledTimes(1);
  expect([...fixture.search.mock.calls[0][1]].sort()).toEqual([60, 61]);
  expect(result.answer.segments.length).toBeGreaterThan(0);
}, 180_000);

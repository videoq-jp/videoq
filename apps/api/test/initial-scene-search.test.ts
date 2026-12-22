import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemorySaver } from "@langchain/langgraph";
import { HumanMessage } from "@langchain/core/messages";
import { requestBodyText } from "./helpers/request-body";
import { chatCompletionResponse } from "./helpers/chat-completion-response";
import { getCourseInfo } from "../src/repositories/course-repository";
import type { Bindings } from "../src/types/bindings";
let authorizedScope: unknown;
let duplicateTitles = false;
let catalogSize = 2;
let pageSize = 20;
let lectureTitles = false;
const fixture = vi.hoisted(() => ({ search: vi.fn(), close: vi.fn() }));
vi.mock("../src/repositories/vector-repository", () => ({ openSceneSearch: async (_env: unknown, scope: unknown) => {
  authorizedScope = scope; return { search: fixture.search, close: fixture.close };
} }));
vi.mock("../src/repositories/course-repository", () => ({ getCourseInfo: vi.fn() }));
vi.mock("../src/repositories/video-evidence-repository", () => ({ getVideoEvidence: async (_env: unknown, _scope: unknown, id: number) => ({
  id, title: "CNN LeNet", fileKey: "fixture", sourceType: "uploaded", transcriptTooLarge: false,
  transcript: "1\n00:01:00,000 --> 00:01:30,000\nWINDOW_EVIDENCE: LeNet uses convolutions.",
}) }));
const { runRag, streamRag } = await import("../src/features/chat/rag");
const { planInitialSceneSearch, retrieveInitialScenes } = await import("../src/lib/initial-scene-search");
const providerFetch = globalThis.fetch;
const env = { OPENAI_API_KEY: "sk-test", OPENAI_BASE_URL: "https://openai.test/v1" } as Bindings;
const params = { ownerUserId: "00000000-0000-4000-8000-000000000005", courseId: 3,
  videoIds: [60, 61], locale: "ja", messages: [{ role: "user", content: "GPTとは" }] };
const hit = { videoId: 61, videoTitle: "CNN LeNet", startTime: "00:01:00", endTime: "00:02:00", content: "fixture evidence" };
let order: string[];
let requests: Record<string, any>[];
let plan: { requested_video: string | null; query: string; video_ids: number[] | null };
let answerTurns: Record<string, unknown>[];
let plannerTurns: Record<string, unknown>[];
function response(content: unknown) { return { choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(content && typeof content === "object" && "requested_video" in content ? { needs_course_info: false, ...content } : content) } }] }; }
function tool(name: string, args: unknown, id = "additional") { return { choices: [{ finish_reason: "tool_calls", message: { role: "assistant", content: null,
  tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] }; }
const answer = () => response({ segments: [{ text: "Fixture answer", sourceIds: [1] }] });
beforeEach(() => {
  order = []; requests = []; plannerTurns = []; duplicateTitles = false;
  catalogSize = 2; pageSize = 20; lectureTitles = false;
  vi.mocked(getCourseInfo).mockReset().mockImplementation(async (_env, _id, _owner, options) => ({
    name: "Mixed course", description: "", video_count: catalogSize,
    videos: Array.from({ length: catalogSize }, (_, index) => ({ id: index + 60,
      title: lectureTitles ? `第${index + 7}回 論理回路` : duplicateTitles ? "CNN LeNet" : index === 0 ? "TypeScript" : "CNN LeNet",
      description: "", order: index, status: "completed" })).slice(options.videoOffset, options.videoOffset + Math.min(pageSize, options.videoLimit)),
  }));
  plan = { requested_video: null, query: "GPT Generative Pre-trained Transformer", video_ids: null };
  answerTurns = [answer()]; fixture.close.mockReset();
  fixture.search.mockReset().mockImplementation(async (_query, videoIds) => {
    order.push("search");
    return [{ ...hit, videoId: videoIds?.[0] ?? hit.videoId }];
  });
  vi.stubGlobal("fetch", async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(requestBodyText(init.body)); requests.push(body);
    const planning = ['videoq_search_plan', 'videoq_video_selection'].includes(body.response_format?.json_schema?.name);
    let value;
    if (planning) {
      order.push("plan");
      if (plannerTurns.length) value = plannerTurns.shift();
      else value = response(plan);
    } else { order.push("answer"); value = answerTurns.shift() ?? answer(); }
    return chatCompletionResponse(value, body.stream, `request-${requests.length}`);
  });
});
afterEach(() => vi.unstubAllGlobals());
async function execute(stream: boolean, overrides: Partial<Parameters<typeof runRag>[1]> = {}, runtimeEnv = env) {
  const input = { ...params, ...overrides };
  if (!stream) return { result: await runRag(runtimeEnv, input), chunks: [] as any[] };
  const chunks = [];
  for await (const chunk of streamRag(runtimeEnv, input)) chunks.push(chunk);
  return { result: chunks.find(chunk => "final" in chunk)?.final, chunks };
}
describe.each([false, true])("mandatory scene retrieval (stream=%s)", stream => {
  it.each(["TypeScriptとは", "CNNとは", "GPTとは"])("searches before answer after a topic switch: %s", async question => {
    plan.query = question;
    const { result, chunks } = await execute(stream, { messages: [
      { role: "user", content: "TypeScriptの動画について" },
      { role: "assistant", content: "CNNとGPTは講座に含まれません。" }, { role: "user", content: question },
    ] });
    expect(order).toEqual(["plan", "search", "answer"]);
    expect(fixture.search).toHaveBeenCalledWith(question, undefined, expect.any(AbortSignal));
    expect(JSON.stringify(requests.at(-1)?.messages)).toContain("sourceId");
    expect(JSON.stringify(requests.at(-1)?.messages)).toContain("fixture evidence");
    if (!stream) expect(result?.answer.sources).toHaveLength(1);
    else expect(JSON.stringify(chunks)).toContain("searchCompleted");
    expect(fixture.close).toHaveBeenCalledTimes(1);
  });
  it.each(["動画ID60ではなく動画ID61の内容を教えて", "動画ID999ではなく動画ID61の内容を教えて"])("excludes corrected ID mentions: %s", async content => {
    plan = { requested_video: "CNN LeNet", query: "CNN", video_ids: [61] };
    await execute(stream, { messages: [{ role: "user", content }] });
    expect(fixture.search.mock.calls[0][1]).toEqual([61]);
  });
  it.each(["動画ID `999` の内容", '動画ID "999" の内容', "動画ID「999」の内容", "動画ID unknown の内容"])("fails closed for formatted or unresolved IDs: %s", async content => {
    await expect(execute(stream, { messages: [{ role: "user", content }] })).rejects.toMatchObject({ name: "VideoSelectionError" });
    expect(fixture.search).not.toHaveBeenCalled(); expect(order).not.toContain("answer");
  });
  it.each(["動画ID `61` の内容", '動画ID "61" の内容', "動画ID `61` の内容は何ですか？"])("preserves formatted authorized IDs: %s", async content => {
    await execute(stream, { messages: [{ role: "user", content }] });
    expect(fixture.search.mock.calls[0][1]).toEqual([61]);
  });
  it.each(["動画IDという用語の意味は？", "動画IDとは？", "What is a video ID?", "以前の発言「動画ID999」の引用について説明して"])("does not select descriptive mentions: %s", async content => {
    await execute(stream, { messages: [{ role: "user", content }] });
    expect(fixture.search.mock.calls[0][1]).toBeUndefined();
  });
  it("validates a list position independently of duplicate titles", async () => {
    duplicateTitles = true;
    plan = { requested_video: "CNN LeNet", query: "CNN", video_ids: [61] };
    await execute(stream, { messages: [{ role: "user", content: "2本目の動画の内容を教えて" }] });
    expect(fixture.search.mock.calls[0][1]).toEqual([61]);
  });
  it("restores the latest confirmed scope in a large course and resets for new topics", async () => {
    const saver = new MemorySaver(); catalogSize = 120;
    const videoIds = Array.from({ length: 120 }, (_, i) => i + 60);
    let checkpointId: string | null = null;
    for (const [content, scope] of [["動画ID60の内容", [60]], ["動画ID61の内容", [61]], ["この動画の具体例", [61]], ["具体例は？", [61]], ["なぜGPTは文章を生成できる？", null], ["GPTとは", null], ["この動画ではなく講座全体の概要", null]] as const) {
      plan = { requested_video: scope ? "CNN LeNet" : null, query: content, video_ids: scope ? [...scope] : null };
      answerTurns = [response({ segments: [{ text: "Fixture answer", sourceIds: [scope?.[0] === 60 ? 1 : 2] }] })];
      const { result } = await execute(stream, { videoIds, messages: [{ role: "user", content }], memory: { saver, threadId: "large", checkpointId } });
      checkpointId = result!.checkpointId!;
      const saved = await saver.get({ configurable: { thread_id: "large", checkpoint_id: checkpointId } });
      expect(saved?.channel_values.confirmedSearchScope).toEqual({ videoIds: scope ? [...scope] : null });
      if (content === "動画ID61の内容") {
        // Simulate native history removed by compaction: the established scope
        // must survive independently of tool messages and accumulated citations.
        const tuple = (await saver.getTuple({ configurable: { thread_id: "large", checkpoint_id: checkpointId } }))!;
        const compacted = await saver.put(tuple.config, { ...tuple.checkpoint,
          channel_values: { ...tuple.checkpoint.channel_values, messages: [] },
        }, tuple.metadata!, {});
        checkpointId = compacted.configurable!.checkpoint_id as string;
      }
      expect(fixture.search.mock.calls.at(-1)![1]).toEqual(scope ? [...scope] : undefined);
    }
    expect(getCourseInfo).not.toHaveBeenCalled();
  });
  it.each(["動画ID60か動画ID61の内容", "動画ID60ではない動画の内容", "動画ID60と動画ID unknownの内容"])("does not turn ambiguous mentions into a selection: %s", async content => {
    await expect(execute(stream, { messages: [{ role: "user", content }] })).rejects.toMatchObject({ name: "VideoSelectionError" });
    expect(fixture.search).not.toHaveBeenCalled();
  });
  it("does not let historical quotes erase a current inaccessible selection", async () => {
    await expect(execute(stream, { messages: [{ role: "user", content: '以前の発言「動画ID60」を引用します。動画ID `999` の内容を教えて' }] })).rejects.toMatchObject({ name: "VideoSelectionError" });
    expect(fixture.search).not.toHaveBeenCalled();
  });
  it("resolves an unlabelled correction without selecting the excluded ID", async () => {
    await execute(stream, { messages: [{ role: "user", content: "動画ID999ではなく61の内容" }] });
    expect(fixture.search.mock.calls[0][1]).toEqual([61]);
  });
  it("uses registered lecture numbers rather than list positions", async () => {
    lectureTitles = true;
    plan = { requested_video: "第8回 論理回路", query: "論理回路", video_ids: [61] };
    await execute(stream, { messages: [{ role: "user", content: "第8回の内容を説明して" }] });
    expect(fixture.search.mock.calls[0][1]).toEqual([61]);
  });
  it("rejects an ID inferred from the lecture number as a list position", async () => {
    lectureTitles = true;
    plan = { requested_video: "第8回 論理回路", query: "論理回路", video_ids: [60] };
    await expect(execute(stream, { messages: [{ role: "user", content: "第8回の内容" }] })).rejects.toMatchObject({ name: "VideoSelectionError" });
    expect(fixture.search).not.toHaveBeenCalled();
  });
  it("resolves a positional selection even when the planner drops it", async () => {
    await execute(stream, { messages: [{ role: "user", content: "2本目の動画の内容" }] });
    expect(fixture.search.mock.calls[0][1]).toEqual([61]);
  });
  it("resolves a lecture selection even when the planner drops it", async () => {
    lectureTitles = true;
    await execute(stream, { messages: [{ role: "user", content: "第8回の内容" }] });
    expect(fixture.search.mock.calls[0][1]).toEqual([61]);
  });
  it("identifies a video with metadata and constrains additional searches", async () => {
    plan = { requested_video: "CNN LeNet", query: "LeNet", video_ids: [61] };
    answerTurns = [tool("search_scenes", { query: "CNN", video_ids: null }), answer()];
    await execute(stream, { messages: [{ role: "user", content: "CNN LeNetの動画を説明して" }] });
    expect(fixture.search.mock.calls.map(call => call.slice(0, 2))).toEqual([["LeNet", [61]], ["CNN", [61]]]);
    expect(authorizedScope).toMatchObject({ videoIds: [60, 61] });
  });
  it("resolves a unique registered title when the planner omits its numeric ID", async () => {
    plan = { requested_video: "CNN LeNet", query: "LeNet", video_ids: null };
    await execute(stream, { messages: [{ role: "user", content: "CNN LeNetの動画について" }] });
    expect(fixture.search.mock.calls[0].slice(0, 2)).toEqual(["LeNet", [61]]);
  });
  it("does not widen an ambiguous title selection", async () => {
    duplicateTitles = true;
    plan = { requested_video: "CNN LeNet", query: "LeNet", video_ids: null };
    await expect(execute(stream, { messages: [{ role: "user", content: "CNN LeNetの動画について" }] })).rejects.toThrow();
    expect(fixture.search).not.toHaveBeenCalled(); expect(order).not.toContain("answer");
  });
  it.each([
    { requested_video: "unknown video", query: "unknown video", video_ids: null },
    { requested_video: "CNN LeNet", query: "private video", video_ids: [999] },
    { requested_video: "GPTとは", query: "invented video", video_ids: [60] },
  ])("does not broaden unresolved or unauthorized selection: %j", async invalid => {
    plan = invalid; await expect(execute(stream)).rejects.toThrow();
    expect(fixture.search).not.toHaveBeenCalled(); expect(order).not.toContain("answer");
  });
  it.each(["動画ID 999の内容", "video ID: 999", "ID 999", "動画ID 60,999の説明", "動画ID -1", "動画ID 60.5", "動画ID 60と999"])("blocks an inaccessible explicit ID despite a dropped plan: %s", async question => {
    await expect(execute(stream, { messages: [{ role: "user", content: question }] })).rejects.toMatchObject({ name: "VideoSelectionError", reason: "out_of_scope" });
    expect(fixture.search).not.toHaveBeenCalled(); expect(order).not.toContain("answer");
  });
  it("retains authorized explicit IDs even when the planner erases or changes them", async () => {
    plan.video_ids = [60]; plan.requested_video = "other video";
    await execute(stream, { messages: [{ role: "user", content: "動画ID 61について" }] });
    expect(fixture.search.mock.calls[0].slice(0, 2)).toEqual([plan.query, [61]]);
  });
  it("keeps all explicitly selected IDs instead of treating the authorization list as a selection", async () => {
    await execute(stream, { messages: [{ role: "user", content: "video IDs 60 and 61について" }] });
    expect(fixture.search.mock.calls[0][1]).toEqual([60, 61]);
  });
  it("does not carry an old explicit ID into a new standalone topic", async () => {
    await execute(stream, { messages: [{ role: "user", content: "動画ID 999" }, { role: "assistant", content: "Specify a video" }, { role: "user", content: "GPTとは" }] });
    expect(fixture.search.mock.calls[0][1]).toBeUndefined();
  });
  it("checks hidden duplicate titles on the next page even with model-supplied IDs", async () => {
    duplicateTitles = true; pageSize = 1;
    plan = { requested_video: "CNN LeNet", query: "CNN", video_ids: [60] };
    await expect(execute(stream)).rejects.toMatchObject({ name: "VideoSelectionError" });
    expect(getCourseInfo).toHaveBeenCalledTimes(2); expect(fixture.search).not.toHaveBeenCalled();
  });
  it("completes pagination before filling a unique title's ID", async () => {
    pageSize = 1; plan = { requested_video: "TypeScript", query: "TypeScript", video_ids: null };
    await execute(stream);
    expect(getCourseInfo).toHaveBeenCalledTimes(2);
    expect(fixture.search.mock.calls[0][1]).toEqual([60]);
  });
  it("owns pagination from the first page through the terminal page", async () => {
    duplicateTitles = true; pageSize = 1;
    plan = { requested_video: "CNN LeNet", query: "CNN", video_ids: null };
    await expect(execute(stream)).rejects.toMatchObject({ name: "VideoSelectionError" });
    expect(getCourseInfo).toHaveBeenCalledTimes(2); expect(fixture.search).not.toHaveBeenCalled();
  });
  it("asks for clarification when the shared metadata budget cannot complete the catalog", async () => {
    catalogSize = 120; plan = { requested_video: "TypeScript", query: "TypeScript", video_ids: null };
    await expect(execute(stream)).rejects.toMatchObject({ name: "VideoSelectionError" });
    expect(getCourseInfo).toHaveBeenCalledTimes(5); expect(fixture.search).not.toHaveBeenCalled();
    expect(order).not.toContain("answer");
  });
  it("counts the mandatory search in the same three-search budget", async () => {
    answerTurns = [1, 2, 3].map(n => tool("search_scenes", { query: `extra ${n}`, video_ids: null }, `extra${n}`));
    answerTurns.push(answer()); await execute(stream);
    expect(fixture.search).toHaveBeenCalledTimes(3);
    expect(fixture.search.mock.calls.map(call => call[0])).toEqual([plan.query, "extra 1", "extra 2"]);
    expect(JSON.stringify(requests.at(-1)?.messages)).toContain("Search limit reached");
  });
  it("passes zero-hit limitations to ReAct and permits further investigation", async () => {
    fixture.search.mockResolvedValueOnce([]);
    answerTurns = [tool("search_scenes", { query: "Transformer", video_ids: null }), answer()];
    await execute(stream); expect(fixture.search).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(requests.at(-1)?.messages)).toContain("does not establish absence from the course");
  });
  it("propagates an aborted search without generating an answer", async () => {
    fixture.search.mockRejectedValue(new DOMException("Search aborted", "AbortError"));
    await expect(execute(stream)).rejects.toThrow();
    expect(order).not.toContain("answer"); expect(fixture.close).toHaveBeenCalledTimes(1);
  });
  it("propagates search failure without generating an absence answer", async () => {
    fixture.search.mockRejectedValue(new Error("search unavailable"));
    await expect(execute(stream)).rejects.toThrow(); expect(order).not.toContain("answer");
    expect(fixture.close).toHaveBeenCalledTimes(1);
  });
  it("preserves ReAct subtitle navigation after initial retrieval", async () => {
    answerTurns = [tool("read_video_window", { video_id: 61, start_seconds: 60, end_seconds: 90, context_seconds: 0 }), answer()];
    await execute(stream);
    expect(fixture.search).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(requests.at(-1)?.messages)).toContain("WINDOW_EVIDENCE");
  });
  it("rejects an additional search outside the selected video", async () => {
    plan = { requested_video: "ID 61", query: "CNN", video_ids: [61] };
    answerTurns = [tool("search_scenes", { query: "TypeScript", video_ids: [60] })];
    await expect(execute(stream, { messages: [{ role: "user", content: "ID 61の内容" }] })).rejects.toThrow(); expect(fixture.search).toHaveBeenCalledTimes(1);
  });
});
it("restores checkpoint history for follow-ups and persists native evidence/citation IDs", async () => {
  const saver = new MemorySaver();
  const first = await runRag(env, { ...params, memory: { saver, threadId: "mandatory", checkpointId: null } });
  const checkpointId = first.checkpointId!;
  expect(checkpointId).toBeTruthy(); plan.query = "GPTの具体例";
  await runRag(env, { ...params, messages: [{ role: "user", content: "具体例は？" }],
    memory: { saver, threadId: "mandatory", checkpointId } });
  const planning = requests.filter(request => (JSON.stringify(request.response_format) ?? '').includes('"requested_video"')).at(-1)!;
  expect(JSON.stringify(planning.messages)).toContain("GPTとは");
  expect(JSON.stringify(planning.messages)).toContain("具体例は？"); expect(fixture.search).toHaveBeenCalledTimes(2);
  const saved = await saver.get({ configurable: { thread_id: "mandatory" } });
  expect(JSON.stringify(saved?.channel_values)).toContain("initial_search_");
  expect(JSON.stringify(saved?.channel_values)).toContain("evidenceSources");
});
it("resolves \"this video\" to the only authorized video without prior scope", async () => {
  plan = { ...plan, requested_video: "this video", video_ids: null };
  await runRag(env, { ...params, videoIds: [61], messages: [{ role: "user", content: "What is said in this video? Summarize it and cite the transcript evidence." }] });
  expect(fixture.search.mock.calls[0][1]).toEqual([61]);
});
it("does not inherit a confirmed selection when resetting a conversation", async () => {
  const saver = new MemorySaver();
  await runRag(env, { ...params, messages: [{role: "user", content: "動画ID61の内容"}], memory: { saver, threadId: "reset", checkpointId: null } });
  await expect(runRag(env, { ...params, messages: [{role: "user", content: "この動画の具体例"}], memory: { saver, threadId: "reset", checkpointId: null } })).rejects.toMatchObject({ name: "VideoSelectionError" });
  expect(fixture.search).toHaveBeenCalledTimes(1);
});
it("cancels mandatory search before invoking the answer model", async () => {
  const controller = new AbortController();
  fixture.search.mockImplementation(async () => { controller.abort(); return [hit]; });
  await expect((async () => { for await (const _chunk of streamRag(env, params, controller.signal)) { /* consume */ } })()).rejects.toThrow();
  expect(order).not.toContain("answer"); expect(fixture.close).toHaveBeenCalledTimes(1);
});

it.each([false, true])("preserves citation identities while narrowing a checkpoint follow-up (stream=%s)", async stream => {
  const saver = new MemorySaver();
  fixture.search.mockResolvedValueOnce([{ ...hit, videoId: 60, videoTitle: "TypeScript" }]);
  const first = await runRag(env, { ...params, memory: { saver, threadId: "selected", checkpointId: null } });
  plan = { requested_video: "CNN LeNet", query: "LeNet", video_ids: [61] };
  answerTurns = [response({ segments: [{ text: "LeNet", sourceIds: [2] }] })];
  const { result } = await execute(stream, { messages: [{ role: "user", content: "CNN LeNetの動画について" }],
    memory: { saver, threadId: "selected", checkpointId: first.checkpointId! } });
  expect(result?.answer.sources).toEqual([expect.objectContaining({ id: 2, video_id: 61 })]);
  expect(result?.answer.segments[0].sourceIds).toEqual([2]);
  const saved = await saver.get({ configurable: { thread_id: "selected" } });
  expect(saved?.channel_values.evidenceSources).toHaveLength(2);
});

it("does not use prior citations as a complete title catalog", async () => {
  const saver = new MemorySaver();
  const first = await runRag(env, { ...params, memory: { saver, threadId: "partial-sources", checkpointId: null } });
  duplicateTitles = true; pageSize = 1;
  plan = { requested_video: "CNN LeNet", query: "CNN", video_ids: null };
  await expect(runRag(env, { ...params, messages: [{ role: "user", content: "CNN LeNetの動画について" }],
    memory: { saver, threadId: "partial-sources", checkpointId: first.checkpointId! } })).rejects.toMatchObject({ name: "VideoSelectionError" });
  expect(fixture.search).toHaveBeenCalledTimes(1);
});

it("cancels catalog completion without invoking search or the answer model", async () => {
  const controller = new AbortController();
  const started = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof getCourseInfo>>>();
  vi.mocked(getCourseInfo).mockImplementation(async () => { started.resolve(); return pending.promise; });
  plan = { requested_video: "CNN LeNet", query: "CNN", video_ids: null };
  const consumed = (async () => { for await (const _chunk of streamRag(env, params, controller.signal)) { /* consume */ } })();
  try {
    await started.promise;
    controller.abort();
    await expect(consumed).rejects.toThrow();
    expect(fixture.search).not.toHaveBeenCalled(); expect(order).not.toContain("answer");
  } finally { pending.resolve(null); }
});

describe.each([false, true])('current evidence citation enforcement (stream=%s)', stream => {
  async function consume(input: Parameters<typeof runRag>[1], chunks: any[]) {
    if (!stream) return runRag(env, input);
    for await (const chunk of streamRag(env, input)) chunks.push(chunk);
    return chunks.find(chunk => 'final' in chunk)?.final;
  }
  const cited = (ids: number[]) => response({ segments: [{ text: 'Evidence-based answer', sourceIds: ids }] });
  const citationItems = (request: Record<string, any>) => request.response_format.json_schema.schema.properties.segments.items.properties.sourceIds;

  it.each([1, 61, 999])('rejects stale, video, or unknown ID %s without streaming its link', async invalidId => {
    const saver = new MemorySaver();
    const first = await runRag(env, { ...params, memory: { saver, threadId: 'collision', checkpointId: null } });
    fixture.search.mockResolvedValueOnce([{ ...hit, startTime: '00:03:00', endTime: '00:04:00' }]);
    answerTurns = [cited([invalidId, 2])];
    const chunks: any[] = [];
    await expect(consume({ ...params, memory: { saver, threadId: 'collision', checkpointId: first.checkpointId! } }, chunks))
      .rejects.toMatchObject({ name: 'LlmProviderError' });
    expect(chunks.filter(chunk => 'source' in chunk).map(chunk => chunk.source.id)).not.toContain(invalidId);
    expect(chunks.filter(chunk => 'part' in chunk && chunk.part.type === 'citation').map(chunk => chunk.part.sourceId)).not.toContain(invalidId);
    expect(chunks.some(chunk => 'final' in chunk)).toBe(false);
    expect(citationItems(requests.at(-1)!).items).toEqual(expect.objectContaining({ const: 2 }));
  });

  it('refreshes candidates after additional retrieval and reuses refetched IDs', async () => {
    const saver = new MemorySaver();
    const first = await runRag(env, { ...params, memory: { saver, threadId: 'refetch', checkpointId: null } });
    fixture.search.mockResolvedValueOnce([{ ...hit, startTime: '00:03:00', endTime: '00:04:00' }]);
    const refetch = tool('search_scenes', { query: 'refetch', video_ids: null });
    // Tool preambles can publish current sources before an older ID is refetched.
    (refetch.choices[0].message as { content: string | null }).content = 'Checking evidence';
    answerTurns = [refetch, cited([1, 2])];
    const chunks: any[] = [];
    const result = await consume({ ...params, memory: { saver, threadId: 'refetch', checkpointId: first.checkpointId! } }, chunks);
    expect(result?.answer.segments[0].sourceIds).toEqual([1, 2]);
    const answerRequests = requests.filter(request => !(JSON.stringify(request.response_format) ?? '').includes('"requested_video"'));
    expect(citationItems(answerRequests.at(-2)!).items.const).toBe(2);
    expect(citationItems(answerRequests.at(-1)!).items.enum).toEqual([1, 2]);
    expect(result?.answer.sources.map((source: any) => source.id)).toEqual([1, 2]);
    if (stream) {
      expect(chunks.filter(chunk => 'part' in chunk && chunk.part.type === 'citation').map(chunk => chunk.part.sourceId)).toEqual([1, 2]);
      expect(chunks.filter(chunk => 'source' in chunk).map(chunk => chunk.source.id)).toEqual([2, 1]);
    }
  });

  it.each([{ ids: [] }, { ids: [1] }])('limits zero-evidence answers to empty citations: $ids', async ({ ids }) => {
    fixture.search.mockResolvedValueOnce([]);
    answerTurns = [cited(ids)];
    const chunks: any[] = [];
    const pending = consume(params, chunks);
    if (ids.length) await expect(pending).rejects.toMatchObject({ name: 'LlmProviderError' });
    else expect((await pending)?.answer.segments[0].sourceIds).toEqual([]);
    expect(citationItems(requests.at(-1)!).maxItems).toBe(0);
    expect(chunks.filter(chunk => 'source' in chunk || ('part' in chunk && chunk.part.type === 'citation'))).toEqual([]);
  });
});

describe.each([false, true].flatMap(stream => [false, true].map(separate => ({ stream, separate }))))('declarative search planning (stream=$stream, separate=$separate)', ({ stream, separate }) => {
  const runtimeEnv = { ...env, LLM_SEPARATE_TOOL_SCHEMA: String(separate) } as Bindings;
  const plannerRequests = () => requests.filter(request => ['videoq_search_plan', 'videoq_video_selection'].includes(request.response_format?.json_schema?.name));
  it('uses one tool-free structured request for a topic and persists no planner transcript', async () => {
    const saver = new MemorySaver();
    const { result } = await execute(stream, { memory: { saver, threadId: 'declarative', checkpointId: null } }, runtimeEnv);
    expect(plannerRequests()).toHaveLength(1);
    expect(plannerRequests()[0].tools ?? []).toEqual([]);
    expect(plannerRequests()[0].response_format.type).toBe('json_schema');
    expect(getCourseInfo).not.toHaveBeenCalled();
    expect(fixture.search).toHaveBeenCalledTimes(1);
    expect(result.answer.segments[0].sourceIds).toEqual([1]);
    const saved = await saver.get({ configurable: { thread_id: 'declarative' } });
    const transcript = JSON.stringify(saved?.channel_values.messages);
    expect(transcript).toContain('initial_search_');
    expect(transcript).not.toContain('authorizedVideoIds');
    expect(transcript).not.toContain('unavailable during search planning');
  });
  it.each(['search_scenes', 'get_course_info', 'invented_tool'])('rejects a provider-generated %s call without dispatch or retry', async name => {
    const diagnostic = vi.spyOn(console, 'warn').mockImplementation(() => {});
    plannerTurns = [tool(name, { private_argument: 'do not log' }, 'unexpected')];
    await expect(execute(stream, {}, runtimeEnv)).rejects.toMatchObject({ name: 'LlmProviderError' });
    expect(diagnostic).toHaveBeenCalledWith('Search plan rejected', { phase: 'search_planning', reason: 'unexpected_tool_call' });
    expect(JSON.stringify(diagnostic.mock.calls)).not.toContain('private_argument');
    diagnostic.mockRestore();
    expect(plannerRequests()).toHaveLength(1);
    expect(plannerRequests()[0].tools ?? []).toEqual([]);
    expect(getCourseInfo).not.toHaveBeenCalled();
    expect(fixture.search).not.toHaveBeenCalled();
    expect(order).not.toContain('answer');
  });
  it.each([
    { query: '', requested_video: null, video_ids: null },
    { query: 'GPT', requested_video: null, video_ids: '61' },
    { query: 'GPT', requested_video: null, video_ids: null, tool: 'search_scenes' },
  ])('rejects malformed plans without executing any tool: %j', async invalid => {
    plannerTurns = [response(invalid)];
    await expect(execute(stream, {}, runtimeEnv)).rejects.toMatchObject({ name: 'LlmProviderError' });
    expect(plannerRequests()).toHaveLength(1);
    expect(fixture.search).not.toHaveBeenCalled();
    expect(getCourseInfo).not.toHaveBeenCalled();
  });
  it('resolves semantic titles with application-owned metadata and at most two tool-free model calls', async () => {
    plan = { requested_video: 'CNN LeNetの動画', query: 'LeNet', video_ids: null };
    plannerTurns = [response(plan), response({ targets: [{ video_id: 61, title: 'CNN LeNet' }] })];
    const { result } = await execute(stream, { messages: [{ role: 'user', content: 'CNN LeNetの動画を説明して' }] }, runtimeEnv);
    expect(plannerRequests()).toHaveLength(2);
    for (const request of plannerRequests()) expect(request.tools ?? []).toEqual([]);
    expect(JSON.stringify(plannerRequests()[1].messages)).toContain('catalog');
    expect(getCourseInfo).toHaveBeenCalledTimes(1);
    expect(fixture.search.mock.calls[0].slice(0, 2)).toEqual(['LeNet', [61]]);
    expect(result.answer.sources[0].video_id).toBe(61);
  });
  it('fetches explicitly requested course metadata once without exposing tools', async () => {
    plannerTurns = [response({ ...plan, needs_course_info: true })];
    await execute(stream, { messages: [{ role: 'user', content: '講座名と動画数は？' }] }, runtimeEnv);
    expect(plannerRequests()).toHaveLength(1);
    expect(plannerRequests()[0].tools ?? []).toEqual([]);
    expect(getCourseInfo).toHaveBeenCalledTimes(1);
    expect(fixture.search).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(requests.at(-1)?.messages)).toContain('Mixed course');
  });
  it('propagates a real catalog failure without searching or answering', async () => {
    plan = { requested_video: 'CNN LeNet', query: 'LeNet', video_ids: null };
    vi.mocked(getCourseInfo).mockRejectedValueOnce(new Error('Catalog unavailable'));
    const chunks: any[] = [];
    await expect((async () => {
      if (!stream) return runRag(runtimeEnv, params);
      for await (const chunk of streamRag(runtimeEnv, params)) chunks.push(chunk);
    })()).rejects.toMatchObject({ name: 'LlmProviderError' });
    expect(getCourseInfo).toHaveBeenCalledTimes(1);
    expect(fixture.search).not.toHaveBeenCalled();
    expect(order).not.toContain('answer');
    if (stream) expect(chunks.filter(chunk => chunk.toolProgress).map(chunk => chunk.toolProgress.status)).toEqual(['running', 'error']);
  });
  it('fails closed for malformed catalog totals', async () => {
    plan = { requested_video: 'CNN LeNet', query: 'LeNet', video_ids: null };
    const original = vi.mocked(getCourseInfo).getMockImplementation()!;
    vi.mocked(getCourseInfo).mockImplementation(async (...args) => ({ ...(await original(...args))!, video_count: -1 }));
    await expect(execute(stream, {}, runtimeEnv)).rejects.toMatchObject({ name: 'VideoSelectionError' });
    expect(fixture.search).not.toHaveBeenCalled();
    expect(getCourseInfo).toHaveBeenCalledTimes(1);
  });
  it('preserves explicitly quoted titles even when the planner drops their scope', async () => {
    await execute(stream, { messages: [{ role: 'user', content: '「TypeScript」と「CNN LeNet」の2本の動画を比較して' }] }, runtimeEnv);
    expect(fixture.search.mock.calls[0][1]).toEqual([60, 61]);
    expect(getCourseInfo).toHaveBeenCalledTimes(1);
    expect(plannerRequests()).toHaveLength(1);
  });
  it('does not turn a historical quoted title into a new selection', async () => {
    await execute(stream, { messages: [{ role: 'user', content: '以前「TypeScript」の動画を見ましたが、GPTとは？' }] }, runtimeEnv);
    expect(fixture.search.mock.calls[0][1]).toBeUndefined();
    expect(getCourseInfo).not.toHaveBeenCalled();
  });
  it('selects the corrected quoted title instead of the excluded one', async () => {
    await execute(stream, { messages: [{ role: 'user', content: '「TypeScript」の動画ではなく「CNN LeNet」の動画を説明して' }] }, runtimeEnv);
    expect(fixture.search.mock.calls[0][1]).toEqual([61]);
  });
  it('does not broaden an unavailable quoted title into a course-wide search', async () => {
    await expect(execute(stream, { messages: [{ role: 'user', content: '「TypeScript」と「Unknown」の2本の動画を比較して' }] }, runtimeEnv))
      .rejects.toMatchObject({ name: 'VideoSelectionError' });
    expect(fixture.search).not.toHaveBeenCalled();
  });
  it('resolves multiple named videos without requiring them to share one title', async () => {
    plan = { requested_video: 'TypeScriptとCNN LeNetの動画', query: '比較', video_ids: null };
    plannerTurns = [response(plan), response({ targets: [{ video_id: 60, title: 'TypeScript' }, { video_id: 61, title: 'CNN LeNet' }] })];
    await execute(stream, { messages: [{ role: 'user', content: 'TypeScriptとCNN LeNetの動画を比較して' }] }, runtimeEnv);
    expect(fixture.search.mock.calls[0].slice(0, 2)).toEqual(['比較', [60, 61]]);
  });
  it.each([
    { targets: [{ video_id: 61, title: 'TypeScript' }] },
    { targets: [{ video_id: 61, title: 'CNN LeNet' }, { video_id: 61, title: 'CNN LeNet' }] },
    { targets: [{ video_id: 999, title: 'Private' }] },
  ])('rejects inconsistent or unauthorized catalog selections: %j', async selection => {
    plan = { requested_video: 'LeNetの動画', query: 'LeNet', video_ids: null };
    plannerTurns = [response(plan), response(selection)];
    await expect(execute(stream, {}, runtimeEnv)).rejects.toThrow();
    expect(fixture.search).not.toHaveBeenCalled();
    expect(plannerRequests()).toHaveLength(2);
    const targets = plannerRequests()[1].response_format.json_schema.schema.properties.targets;
    expect(targets.anyOf.find((schema: any) => schema.type === 'array').items.properties.video_id.enum).toEqual([60, 61]);
  });
  it('cannot erase the requested target during catalog resolution', async () => {
    plannerTurns = [response({ requested_video: 'LeNetの動画', query: 'LeNet', video_ids: null }), response({ targets: null })];
    await expect(execute(stream, {}, runtimeEnv)).rejects.toMatchObject({ name: 'VideoSelectionError' });
    expect(plannerRequests()).toHaveLength(2);
    expect(fixture.search).not.toHaveBeenCalled();
  });
  it('does not dispatch tool calls requested during catalog resolution', async () => {
    plannerTurns = [response({ requested_video: 'LeNetの動画', query: 'LeNet', video_ids: null }), tool('search_scenes', {}, 'resolution')];
    await expect(execute(stream, {}, runtimeEnv)).rejects.toMatchObject({ name: 'LlmProviderError' });
    expect(plannerRequests()).toHaveLength(2);
    expect(getCourseInfo).toHaveBeenCalledTimes(1);
    expect(fixture.search).not.toHaveBeenCalled();
  });
});

// Optional local Qwen replay. Start the pinned CPU model on loopback port 18761;
// no production data or credentials are sent. Only planning uses the real model.
describe.skipIf(process.env.SEARCH_PLANNING_LOCAL_REPLAY !== '1')('local model topic/selection replay', () => {
  it.each([
    { question: '動画では、インターネットで「敵対的環境コース」を検索すると何の住所が出てくると述べていますか？', ids: undefined },
    { question: "What do the videos say about searching for 'adversarial environments'?", ids: undefined },
    { question: 'GPTとは', ids: undefined },
    { question: '「CNN LeNet」の動画を説明して', ids: [61] },
    { question: '「TypeScript」と「CNN LeNet」の2本の動画を比較して', ids: [60, 61] },
    { question: '「存在しない講義」の動画を説明して', ids: null },
  ])('preserves the application scope for $question', async ({ question, ids }) => {
    vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
      const body = JSON.parse(requestBodyText(init.body));
      requests.push(body);
      if (['videoq_search_plan', 'videoq_video_selection'].includes(body.response_format?.json_schema?.name)) {
        expect(body.tools ?? []).toEqual([]);
        return providerFetch('http://127.0.0.1:18761/v1/chat/completions', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body), signal: init.signal,
        });
      }
      return chatCompletionResponse(answer(), body.stream);
    });
    const runtimeEnv = { LLM_API_KEY: 'local-replay', LLM_BASE_URL: 'http://127.0.0.1:18761/v1',
      LLM_MODEL: 'chat-local', LLM_MAX_TOKENS: '4096', LLM_SEPARATE_TOOL_SCHEMA: 'true' } as Bindings;
    const result = execute(false, { messages: [{ role: 'user', content: question }] }, runtimeEnv);
    if (ids === null) {
      await expect(result).rejects.toMatchObject({ name: 'VideoSelectionError' });
      expect(fixture.search).not.toHaveBeenCalled();
    } else {
      await result;
      expect(fixture.search.mock.calls[0][1]).toEqual(ids);
      if (ids === undefined) expect(getCourseInfo).not.toHaveBeenCalled();
    }
  }, 120_000);
});

describe('initial retrieval dispatch progress', () => {
  it.each(['search', 'metadata'] as const)('does not count a %s cancelled before MCP dispatch', async stage => {
    const controller = new AbortController();
    const callTool = vi.fn();
    const writer = vi.fn();
    if (stage === 'metadata') plannerTurns = [response({ ...plan, needs_course_info: true })];
    const input: Parameters<typeof retrieveInitialScenes>[0] = {
      env, timeoutMs: 1000, signal: controller.signal, messages: [new HumanMessage('GPTとは')],
      allowedVideoIds: [60, 61],
      tools: [{ name: 'get_course_info' }] as Parameters<typeof retrieveInitialScenes>[0]['tools'],
      client: { callTool } as unknown as Parameters<typeof retrieveInitialScenes>[0]['client'],
      evidenceOptions: { addSource: () => 1, collectContext: () => {} }, writer,
      // Cancellation after planning/ID allocation is still before dispatch.
      nextCallId: () => { controller.abort(); return 1; }, selectVideos: () => {},
    };
    await expect(stage === 'search' ? retrieveInitialScenes(input) : planInitialSceneSearch(input))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(callTool).not.toHaveBeenCalled();
    expect(writer.mock.calls.flatMap(([event]) => event.toolProgress ? [event.toolProgress] : [])).toEqual([]);
  });
});

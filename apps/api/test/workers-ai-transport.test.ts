import { afterEach, describe, expect, it, vi } from "vitest";
import { WORKERS_AI_LLM_MODEL } from "../src/lib/workers-ai-transport";
import { AnswerCostLedger } from "../src/lib/answer-cost-ledger";
import { LlmConfigurationError, LlmProviderError } from "../src/lib/openai";
import { createChatModel } from "../src/lib/chat-model";
import { generateReply, streamReply } from "../src/lib/llm";
import type { Bindings } from "../src/types/bindings";
import { createSceneSearchTool } from "../src/tools/scene-search";
import { answerResponseFormat } from "../src/lib/structured-answer";

const answer = { segments: [{ text: "画像の回答", sourceIds: [] }] };
afterEach(() => vi.unstubAllGlobals());

describe("Workers AI native transport", () => {
  const searchTool = { type: "function" as const, function: { name: "search_scenes", parameters: {
    type: "object", properties: { query: { type: "string" }, video_ids: {
      anyOf: [{ type: "array", items: { type: "integer" } }, { type: "null" }],
    } }, required: ["query", "video_ids"], additionalProperties: false,
  } } };
  const toolCompletion = (args: string, name = "search_scenes") => ({
    id: "native-tool", model: WORKERS_AI_LLM_MODEL, object: "chat.completion", created: 0,
    choices: [{ index: 0, finish_reason: "tool_calls", message: { role: "assistant", content: "まず検索します",
      tool_calls: [{ id: "call-search", type: "function", function: { name, arguments: args } }],
    } }], usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 },
  });
  it.each([
    [false, "null"], [true, "null"], [false, "None"], [true, "None"],
  ] as const)("repairs the observed absent selection before LangChain executes search (stream=%s, value=%s)", async (streaming, absent) => {
    const query = "nullとNoneについて SIFT";
    const run = vi.fn(async () => Response.json(toolCompletion(JSON.stringify({ query, video_ids: absent }))));
    const ledger = new AnswerCostLedger();
    const model = createChatModel({ AI: { run }, LLM_MODEL: WORKERS_AI_LLM_MODEL,
      LLM_SEPARATE_TOOL_SCHEMA: "true" } as Bindings, { timeoutMs: 1000, costLedger: ledger });
    const options = { tools: [searchTool], response_format: answerResponseFormat };
    const calls = [];
    if (streaming) {
      for await (const chunk of await model.stream("SIFTとは", options)) {
        expect(chunk.content).toBe("");
        calls.push(...(chunk.tool_calls ?? []));
      }
    } else {
      const message = await model.invoke("SIFTとは", options);
      expect(message.content).toBe("");
      calls.push(...(message.tool_calls ?? []));
    }
    expect(calls).toHaveLength(1);
    const search = vi.fn(async () => []);
    const definition = createSceneSearchTool({ search, close: async () => undefined }, [42]);
    const args = definition.schema.parse(calls[0].args);
    await definition.invoke(args, { signal: new AbortController().signal });
    expect(search).toHaveBeenCalledWith(query, undefined, expect.any(AbortSignal));
    expect(ledger.calls).toMatchObject([{ status: "completed", usage: { total_tokens: 18 } }]);
  });
  it("shares the binding between answers and summaries without external credentials", async () => {
    const external = vi.fn();
    vi.stubGlobal("fetch", external);
    const run = vi.fn(async (_model: string, body: Record<string, unknown>, _options: Record<string, unknown>) => {
      const completion = { id: "native", model: WORKERS_AI_LLM_MODEL, object: "chat.completion", created: 0,
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(answer) } }],
        usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 } };
      if (!body.stream) return Response.json(completion);
      return new Response(`data: ${JSON.stringify({ id: "native", model: WORKERS_AI_LLM_MODEL,
        object: "chat.completion.chunk", created: 0, choices: [{ index: 0,
          delta: { role: "assistant", content: JSON.stringify(answer) }, finish_reason: "stop" }], usage: { prompt_tokens: 0, completion_tokens: 1, total_tokens: 1 } })}\n\ndata: ${JSON.stringify({ response: "", usage: completion.usage })}\n\ndata: [DONE]\n\n`,
      { headers: { "content-type": "text/event-stream" } });
    });
    const env = { AI: { run }, LLM_MODEL: WORKERS_AI_LLM_MODEL, LLM_MAX_TOKENS: "4096" } as Bindings;
    const ledger = new AnswerCostLedger();
    expect(await generateReply(env, "S", "Q", ledger)).toEqual(answer);
    const chunks = [];
    for await (const chunk of streamReply(env, "S", "Q", undefined, ledger)) chunks.push(chunk);
    expect(chunks.at(-1)).toEqual({ answer });
    await createChatModel(env, { purpose: "conversation_summary", timeoutMs: 1000, costLedger: ledger }).invoke("Summarize");
    expect(run).toHaveBeenCalledTimes(3);
    expect(ledger.calls).toHaveLength(3);
    for (const call of ledger.calls) expect(call).toMatchObject({ status: "completed", usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 } });
    expect(external).not.toHaveBeenCalled();
    for (const [model, body, options] of run.mock.calls) {
      expect(model).toBe(WORKERS_AI_LLM_MODEL);
      expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
      expect(options.returnRawResponse).toBe(true);
    }
  });
  it.each([
    [400, { errors: [{ message: "json_schema unsupported" }] }, LlmConfigurationError],
    [401, { message: "Unauthorized" }, LlmConfigurationError],
    [500, { message: "Unavailable" }, LlmProviderError],
  ] as const)("classifies native HTTP %s failures without retry or fallback", async (status, payload, errorType) => {
    const run = vi.fn(async () => Response.json(payload, { status }));
    const ledger = new AnswerCostLedger();
    await expect(generateReply({ AI: { run }, LLM_MODEL: WORKERS_AI_LLM_MODEL } as Bindings, "S", "Q", ledger)).rejects.toThrow(errorType);
    expect(run).toHaveBeenCalledOnce();
    expect(ledger.calls).toMatchObject([{ status: "failed" }]);
  });
  it.each([false, true])("rejects malformed, refused and truncated native answers (stream=%s)", async streaming => {
    for (const [content, finishReason, refusal] of [
      ["not JSON", "stop", undefined],
      [JSON.stringify({ segments: [] }), "stop", undefined],
      [JSON.stringify(answer), "length", undefined],
      [JSON.stringify(answer), "stop", "refused"],
    ] as const) {
      const run = vi.fn(async () => streaming
        ? new Response(`data: ${JSON.stringify({ choices: [{ delta: { content, ...(refusal ? { refusal } : {}) }, finish_reason: finishReason }] })}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } })
        : Response.json({ choices: [{ message: { content, ...(refusal ? { refusal } : {}) }, finish_reason: finishReason }] }));
      const env = { AI: { run }, LLM_MODEL: WORKERS_AI_LLM_MODEL } as Bindings;
      const attempt = async () => {
        if (streaming) { for await (const _chunk of streamReply(env, "S", "Q")) { /* consume validation */ } }
        else await generateReply(env, "S", "Q");
      };
      await expect(attempt()).rejects.toThrow(LlmProviderError);
      expect(run).toHaveBeenCalledOnce();
    }
  });
  it("cancels native inference without the OpenAI protocol bridge", async () => {
    const controller=new AbortController();
    const started=Promise.withResolvers<void>();
    const run=vi.fn((_model:unknown,_input:unknown,options:{signal:AbortSignal})=>new Promise<Response>((_resolve,reject)=>{
      options.signal.addEventListener('abort',()=>reject(options.signal.reason instanceof Error ? options.signal.reason : new Error('Aborted')),{once:true}); started.resolve();
    }));
    const model=createChatModel({AI:{run},LLM_MODEL:WORKERS_AI_LLM_MODEL} as unknown as Bindings,{timeoutMs:1000});
    const pending=model.invoke('test',{signal:controller.signal});
    const reason=new DOMException('Disconnected','AbortError');
    const assertion=expect(pending).rejects.toBe(reason);
    await started.promise;controller.abort(reason);await assertion;expect(run).toHaveBeenCalledOnce();
  });
});

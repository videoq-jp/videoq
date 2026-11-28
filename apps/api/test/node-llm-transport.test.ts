import { createServer, type Server } from "node:http";
import { Agent, getGlobalDispatcher, setGlobalDispatcher } from "undici";
import { afterEach, expect, it } from "vitest";
import { HumanMessage } from "@langchain/core/messages";
import { createChatModel } from "../src/lib/chat-model";
import { createNodeLlmTransport } from "../src/runtime/llm-transport";
import type { Bindings } from "../src/types/bindings";

const servers: Server[] = [];
const timers: ReturnType<typeof setTimeout>[] = [];
afterEach(async () => {
  timers.forEach(clearTimeout); timers.length = 0;
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
async function endpoint(handler: Parameters<typeof createServer>[0]) {
  const server = createServer(handler); servers.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing local endpoint");
  return `http://127.0.0.1:${address.port}`;
}

it.each([false, true])("honors the model deadline beyond the default dispatcher's header limit (stream=%s)", async streaming => {
  const url = await endpoint((request, response) => {
    request.resume();
    request.on("end", () => timers.push(setTimeout(() => {
      response.writeHead(200, { "Content-Type": streaming ? "text/event-stream" : "application/json" });
      const base = { id: "local", created: 1, model: "local" };
      if (streaming) {
        response.end(`data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta: { content: "Completed" }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
      } else response.end(JSON.stringify({ ...base, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: "Completed" }, finish_reason: "stop" }] }));
    }, 2200)));
  });
  const previous = getGlobalDispatcher();
  const shortDefault = new Agent({ headersTimeout: 100, bodyTimeout: 100 });
  const transport = createNodeLlmTransport(5000);
  setGlobalDispatcher(shortDefault);
  try {
    const env = { OPENAI_API_KEY: "local", OPENAI_BASE_URL: url + "/v1", LLM_MODEL: "local", LLM_FETCH: transport.fetch } as Bindings;
    const model = createChatModel(env, { maxTokens: 32, timeoutMs: 5000 });
    if (streaming) {
      let text = "";
      for await (const chunk of await model.stream([new HumanMessage("Local deadline test")])) text += chunk.text;
      expect(text).toBe("Completed");
    } else expect((await model.invoke([new HumanMessage("Local deadline test")])).text).toBe("Completed");
  } finally {
    setGlobalDispatcher(previous);
    await Promise.all([transport.close(), shortDefault.destroy()]);
  }
}, 10_000);

it("cancels a streaming body when the caller aborts", async () => {
  const url = await endpoint((_request, response) => { response.writeHead(200); response.write("first"); });
  const transport = createNodeLlmTransport(5000);
  const controller = new AbortController();
  try {
    const response = await transport.fetch(url, { signal: controller.signal });
    const body = response.text(); controller.abort();
    await expect(body).rejects.toMatchObject({ name: "AbortError" });
  } finally { await transport.close(); }
});

it("bounds an unanswered request by its configured ceiling", async () => {
  const url = await endpoint(request => { request.resume(); });
  const transport = createNodeLlmTransport(100);
  try { await expect(transport.fetch(url)).rejects.toMatchObject({ name: "TimeoutError" }); }
  finally { await transport.close(); }
});

it("bounds a stalled streaming body by its configured ceiling", async () => {
  const url = await endpoint((_request, response) => { response.writeHead(200); response.write("first"); });
  const transport = createNodeLlmTransport(100);
  try {
    const response = await transport.fetch(url);
    await expect(response.text()).rejects.toMatchObject({ name: "TimeoutError" });
  } finally { await transport.close(); }
});

it("keeps a shorter SDK deadline effective within the transport ceiling", async () => {
  const url = await endpoint(request => { request.resume(); });
  const transport = createNodeLlmTransport(5000);
  try {
    const model = createChatModel({ OPENAI_API_KEY: "local", OPENAI_BASE_URL: url + "/v1", LLM_MODEL: "local", LLM_FETCH: transport.fetch } as Bindings,
      { maxTokens: 32, timeoutMs: 100 });
    const started = performance.now();
    await expect(model.invoke([new HumanMessage("Bounded local request")])).rejects.toThrow();
    expect(performance.now() - started).toBeLessThan(1500);
  } finally { await transport.close(); }
});

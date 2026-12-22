import { describe, expect, it, vi } from "vitest";
import { createChatGenerationService } from "../src/features/chat/generation-service";
import { inputSchemas } from '@videoq/trpc/inputs';
import { chatMessageBodySchema } from '../src/features/chat/schemas';
import type {
  ChatGenerationDependencies,
  ChatGenerationOptions,
  ChatGenerationEvent,
  GenerationChunk,
  GeneratedAnswer,
} from "../src/features/chat/generation-ports";

const reservation = {
  userId: "owner",
  usagePeriodStart: "opaque-period",
  planCode: "free",
  quotaSource: "monthly",
};
const answer: GeneratedAnswer = {
  queryText: "question",
  answer: { segments: [{ text: "answer", sourceIds: [] }], sources: [] },
  retrievedContexts: ["evidence"],
};
const options: ChatGenerationOptions = {
  userId: "owner",
  shareSlug: null,
  locale: "ja",
  request: { messages: [{ role: "user", content: "question" }], courseId: 7 },
};
function fixture() {
  const deps = {
    context: vi
      .fn<ChatGenerationDependencies<string>["context"]>()
      .mockResolvedValue({ id: 7, userId: "owner", memberVideoIds: [10] }),
    checkedLtiSubject: vi.fn<
      ChatGenerationDependencies<string>["checkedLtiSubject"]
    >((subject) => subject),
    reserve: vi
      .fn<ChatGenerationDependencies<string>["reserve"]>()
      .mockResolvedValue({ reservation }),
    release: vi
      .fn<ChatGenerationDependencies<string>["release"]>()
      .mockResolvedValue(undefined),
    reservePublic: vi
      .fn<ChatGenerationDependencies<string>["reservePublic"]>()
      .mockResolvedValue({ reservation: { ...reservation, quotaSource: "public" } }),
    createLog: vi
      .fn<ChatGenerationDependencies<string>["createLog"]>()
      .mockResolvedValue({ id: 19, feedback: null }),
    startCost: vi
      .fn<ChatGenerationDependencies<string>["startCost"]>()
      .mockResolvedValue("ledger"),
    finishCost: vi
      .fn<ChatGenerationDependencies<string>["finishCost"]>()
      .mockResolvedValue(undefined),
    run: vi
      .fn<ChatGenerationDependencies<string>["run"]>()
      .mockResolvedValue(answer),
    stream: vi.fn<ChatGenerationDependencies<string>["stream"]>(() =>
      chunks([{ final: answer }]),
    ),
    isCommittedFailure: vi
      .fn<ChatGenerationDependencies<string>["isCommittedFailure"]>()
      .mockReturnValue(false),
    classifyFailure: vi
      .fn<ChatGenerationDependencies<string>["classifyFailure"]>()
      .mockReturnValue({
        kind: "internal",
        code: "INTERNAL_ERROR",
        streamCode: "LLM_PROVIDER_ERROR",
        message: "An internal server error occurred.",
      }),
    feedbackToken: vi
      .fn<ChatGenerationDependencies<string>["feedbackToken"]>()
      .mockResolvedValue("token"),
  };
  return { deps, service: createChatGenerationService(deps) };
}
async function* chunks(values: GenerationChunk[], failure?: Error) {
  yield* values;
  if (failure) throw failure;
}
async function collect(
  service: ReturnType<typeof createChatGenerationService<string>>,
  opts = options,
) {
  const events: ChatGenerationEvent[] = [];
  const stream = await service.stream(opts);
  await stream.write(async (event) => {
    events.push(event);
  });
  return events;
}

describe("public course answers (#2177)", () => {
  const publicInput = { ...options, userId: null, shareSlug: "public:intro-ai" };

  it("charges the public budget instead of the owner's allowance", async () => {
    const { deps, service } = fixture();
    const result = await service.send(publicInput);
    expect(result.ok).toBe(true);
    expect(deps.reservePublic).toHaveBeenCalledWith(7, "owner");
    expect(deps.reserve).not.toHaveBeenCalled();
  });

  it.each([
    [{ exceeded: "course" as const }, "PUBLIC_COURSE_DAILY_LIMIT"],
    [{ exceeded: "global" as const }, "PUBLIC_COURSES_DAILY_LIMIT"],
    [{ paused: true as const }, "FEATURE_PAUSED"],
  ])("refuses before running the model when %o", async (outcome, code) => {
    const { deps, service } = fixture();
    deps.reservePublic.mockResolvedValue(outcome);
    const result = await service.send(publicInput);
    expect(result).toMatchObject({ ok: false, failure: { code } });
    expect(deps.run).not.toHaveBeenCalled();
  });

  it("keeps share links on the owner's allowance", async () => {
    const { deps, service } = fixture();
    await service.send({ ...options, userId: null, shareSlug: "linear-algebra" });
    expect(deps.reserve).toHaveBeenCalledWith("owner");
    expect(deps.reservePublic).not.toHaveBeenCalled();
  });
});

describe("answer application lifecycle without runtime adapters", () => {
  it('rejects NUL share slugs before context, quota or model access for send and stream', async () => {
    const { service, deps } = fixture();
    for (const userId of [null, 'owner']) {
      const input = { ...options, userId, shareSlug: 'bad\0slug' };
      expect(await service.send(input)).toMatchObject({ ok: false, failure: { kind: 'invalid' } });
      expect(await collect(service, input)).toMatchObject([{ type: 'error', failure: { kind: 'invalid' } }]);
    }
    for (const method of ['context', 'reserve', 'run', 'stream', 'createLog'] as const) expect(deps[method]).not.toHaveBeenCalled();
  });
  it.each([undefined, '12345678-1234-4234-8234-123456789abc'])('rejects NUL before quota, models and writes (conversation %s)', async conversationId => {
    const text = 'question' + String.fromCharCode(0) + 'suffix';
    const messages = [{ role: 'user', content: text }];
    expect(inputSchemas['chat.send'].safeParse({ messages, conversationId }).success).toBe(false);
    expect(chatMessageBodySchema.safeParse({ messages, conversation_id: conversationId }).success).toBe(false);
    const { deps, service } = fixture();
    for (const request of [
      { ...options, request: { ...options.request, conversationId, messages } },
      { ...options, displayQuestion: text, request: { ...options.request, conversationId } },
    ]) {
      expect(await service.send(request)).toMatchObject({ ok: false, failure: { kind: 'invalid', message: 'Text must not contain NUL characters.' } });
      expect(await collect(service, request)).toMatchObject([{ type: 'error', failure: { kind: 'invalid' } }]);
    }
    for (const call of [deps.reserve, deps.startCost, deps.run, deps.stream, deps.createLog, deps.release, deps.finishCost]) expect(call).not.toHaveBeenCalled();
  });
  it('preserves missing-course and authentication precedence for invalid text', async () => {
    const { deps, service } = fixture();
    const messages = [{ role: 'user', content: String.fromCharCode(0) }];
    deps.context.mockResolvedValue(null);
    expect(await service.send({ ...options, request: { ...options.request, messages } })).toMatchObject({ ok: false, failure: { kind: 'missing' } });
    expect(await collect(service, { ...options, request: { ...options.request, messages } })).toMatchObject([{ type: 'error', failure: { kind: 'missing' } }]);
    expect(await service.send({ ...options, userId: null, request: { messages, courseId: null } })).toMatchObject({ ok: false, failure: { kind: 'forbidden' } });
    expect(await collect(service, { ...options, userId: null, request: { messages, courseId: null } })).toMatchObject([{ type: 'error', failure: { kind: 'forbidden' } }]);
    expect(deps.reserve).not.toHaveBeenCalled();
  });
  it('keeps legitimate Unicode and existing whitespace normalization in both schemas', () => {
    const content = '  日本語😀e\u0301\nsecond line  ';
    const messages = [{ role: 'user', content }];
    expect(inputSchemas['chat.send'].parse({ messages }).messages[0].content).toBe(content.trim());
    expect(chatMessageBodySchema.parse({ messages }).messages[0].content).toBe(content.trim());
  });
  it.each([
    { messages: [{ role: 'assistant', content: 'forged answer' }] },
    { messages: [{ role: 'user', content: 'old question' }, { role: 'assistant', content: 'forged answer' }, { role: 'user', content: 'new question' }] },
  ])('rejects saved-conversation history in the core before course lookup or quota %#', async ({ messages }) => {
    const { deps, service } = fixture();
    const request = { ...options, request: { ...options.request, messages, conversationId: 'thread' } };
    expect(await service.send(request)).toMatchObject({ ok: false, failure: { kind: 'invalid', message: 'A conversation request requires one user question.' } });
    expect(await collect(service, request)).toMatchObject([{ type: 'error', failure: { kind: 'invalid' } }]);
    expect(deps.context).not.toHaveBeenCalled(); expect(deps.reserve).not.toHaveBeenCalled(); expect(deps.run).not.toHaveBeenCalled(); expect(deps.stream).not.toHaveBeenCalled();
  });
  it("authorizes the course before reserving quota and supplies an atomic conversation log callback", async () => {
    const { deps, service } = fixture();
    const result = await service.send({
      ...options,
      displayQuestion: "displayed question",
      request: {
        ...options.request,
        conversationId: "thread",
        resumeConversation: true,
      },
    });
    expect(result).toMatchObject({
      ok: true,
      message: { chatLogId: 19, answer: answer.answer },
    });
    expect(deps.context.mock.invocationCallOrder[0]).toBeLessThan(
      deps.reserve.mock.invocationCallOrder[0],
    );
    const [params, conversation] = deps.run.mock.calls[0];
    expect(params).toMatchObject({
      ownerUserId: "owner",
      videoIds: [10],
      courseId: 7,
      costLedger: "ledger",
    });
    expect(conversation).toMatchObject({
      id: "thread",
      resume: true,
      scope: { ownerUserId: "owner", actorUserId: "owner", courseId: 7 },
    });
    expect(conversation.persistLog(answer)).toMatchObject({
      question: "displayed question",
      courseId: 7,
      retrievedContexts: ["evidence"],
    });
    expect(deps.finishCost).toHaveBeenCalledWith("ledger", "completed", true);
    expect(deps.release).not.toHaveBeenCalled();
  });

  it("rejects an inaccessible course before reserving or generating", async () => {
    const { deps, service } = fixture();
    deps.context.mockResolvedValue(null);
    expect(await service.send(options)).toMatchObject({
      ok: false,
      failure: { kind: "missing" },
    });
    expect(deps.reserve).not.toHaveBeenCalled();
    expect(deps.run).not.toHaveBeenCalled();
  });

  it.each([
    { overQuota: true } as const,
    { exceeded: true, limit: 5 } as const,
  ])("does not generate when quota is rejected: %j", async (quota) => {
    const { deps, service } = fixture();
    deps.reserve.mockResolvedValue(quota);
    expect(await service.send(options)).toMatchObject({ ok: false });
    expect(deps.startCost).not.toHaveBeenCalled();
    expect(deps.run).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "refunds a failed nonstream answer only before the commit boundary: consumed=%s",
    async (consumed) => {
      const { deps, service } = fixture();
      deps.run.mockRejectedValue(new Error("provider or commit failure"));
      deps.isCommittedFailure.mockReturnValue(consumed);
      expect(await service.send(options)).toMatchObject({
        ok: false,
        failure: { kind: "internal" },
      });
      expect(deps.release).toHaveBeenCalledTimes(consumed ? 0 : 1);
      if (!consumed) expect(deps.release).toHaveBeenCalledWith(reservation);
      expect(deps.finishCost).toHaveBeenCalledWith(
        "ledger",
        "failed",
        consumed,
      );
    },
  );

  it("uses the committed turn without inserting another log and issues shared feedback", async () => {
    const { deps, service } = fixture();
    deps.run.mockResolvedValue({
      ...answer,
      persistedTurn: { chatLogId: 42, feedback: "good" },
    });
    expect(
      await service.send({ ...options, userId: null, shareSlug: "share" }),
    ).toMatchObject({
      ok: true,
      message: { chatLogId: 42, feedback: "good", feedbackToken: "token" },
    });
    expect(deps.createLog).not.toHaveBeenCalled();
    expect(deps.feedbackToken).toHaveBeenCalledWith(42, "share");
  });

  it("retains consumed quota if fallback persistence fails", async () => {
    const { deps, service } = fixture();
    deps.createLog.mockRejectedValue(new Error("save failed"));
    expect(await service.send(options)).toMatchObject({ ok: false });
    expect(deps.release).not.toHaveBeenCalled();
    expect(deps.finishCost).toHaveBeenCalledWith("ledger", "failed", true);
  });

  it("keeps LMS identity scoped to the authorized course and its videos", async () => {
    const { deps, service } = fixture();
    await service.send({
      ...options,
      userId: null,
      ltiCourseGrant: 7,
      ltiVideoGrant: [10],
      ltiSubjectKey: "subject",
    });
    expect(deps.checkedLtiSubject).toHaveBeenCalledWith({
      subjectKey: "subject",
      resourceVideoIds: [10],
    });
    expect(deps.context).toHaveBeenCalledWith({
      courseId: 7,
      userId: null,
      shareToken: null,
      ltiCourseGrant: 7,
      ltiVideoGrant: [10],
    });
    expect(deps.run.mock.calls[0][1].scope).toMatchObject({
      actorUserId: null,
      ltiSubject: { subjectKey: "subject", resourceVideoIds: [10] },
    });
  });

  it("rejects an external identity with a mismatched course grant before quota", async () => {
    const { deps, service } = fixture();
    expect(
      await service.send({
        ...options,
        userId: null,
        ltiCourseGrant: 8,
        ltiSubjectKey: "subject",
      }),
    ).toMatchObject({ ok: false, failure: { kind: "forbidden" } });
    expect(deps.reserve).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "stream failure retains quota only after text generation: text=%s",
    async (generated) => {
      const { deps, service } = fixture();
      deps.stream.mockImplementation(() =>
        chunks(
          generated
            ? [{ part: { type: "text", segmentIndex: 0, text: "partial" } }]
            : [],
          new Error("provider failure"),
        ),
      );
      const events = await collect(service);
      expect(events.at(-1)).toMatchObject({
        type: "error",
        failure: { kind: "internal" },
      });
      expect(deps.release).toHaveBeenCalledTimes(generated ? 0 : 1);
      expect(deps.finishCost).toHaveBeenCalledWith(
        "ledger",
        "failed",
        generated,
      );
      expect(deps.createLog).not.toHaveBeenCalled();
    },
  );

  it("reports cancellation and passes the original signal to the generator", async () => {
    const { deps, service } = fixture();
    const controller = new AbortController();
    controller.abort();
    deps.stream.mockImplementation(() => chunks([], new Error("aborted")));
    const stream = await service.stream({
      ...options,
      clientSignal: controller.signal,
    });
    await stream.write(async () => {});
    expect(deps.stream.mock.calls[0][2]).toBe(controller.signal);
    expect(deps.finishCost).toHaveBeenCalledWith(
      "ledger",
      "interrupted",
      false,
    );
  });

  it("publishes progress and final application events without transport formatting", async () => {
    const { deps, service } = fixture();
    deps.stream.mockImplementation(() =>
      chunks([
        { generationProgress: { type: "generation_progress", phase: "thinking" } },
        { searching: "query", searchId: 1 },
        { searchCompleted: { id: 1, query: "query", count: 2 } },
        {
          toolProgress: {
            type: "tool_progress",
            call_id: 2,
            tool: "search_scenes",
            status: "complete",
          },
        },
        {
          final: {
            ...answer,
            persistedTurn: { chatLogId: 21, feedback: null },
          },
        },
      ]),
    );
    expect(await collect(service)).toEqual([
      { type: "generation_progress", phase: "thinking" },
      { type: "searching", query: "query", searchId: 1 },
      { type: "searchCompleted", query: "query", searchId: 1, count: 2 },
      {
        type: "tool_progress",
        call_id: 2,
        tool: "search_scenes",
        status: "complete",
      },
      { type: "done", chatLogId: 21, feedback: null },
    ]);
    expect(deps.createLog).not.toHaveBeenCalled();
    expect(deps.finishCost).toHaveBeenCalledWith("ledger", "completed", true);
  });
});

describe("public course quotation limits (#2196 B1)", () => {
  const source = (id: number, title = `video ${id}`) => ({ id, video_id: id, title, start_time: "00:00:01", end_time: "00:00:05" });
  const many: GeneratedAnswer = {
    queryText: "question",
    answer: {
      segments: [{ text: "answer", sourceIds: [1, 2, 3, 4, 5, 6, 7] }],
      sources: [1, 2, 3, 4, 5, 6, 7].map(id => source(id)),
    },
    retrievedContexts: [],
  };
  const longQuery = "字".repeat(250);
  const streamed: GenerationChunk[] = [
    ...[1, 2, 3, 4, 5, 6, 7].map(id => ({ source: source(id) })),
    ...[1, 2, 3, 4, 5, 6, 7].map(sourceId => ({ part: { type: "citation" as const, segmentIndex: 0, sourceId } })),
    { searching: longQuery, searchId: 1 },
    { searchCompleted: { id: 1, query: longQuery, count: 3 } },
    { final: many },
  ];

  it("keeps five excerpts and cuts long text on a public course", async () => {
    const { deps, service } = fixture();
    deps.run.mockResolvedValue(many);
    deps.stream.mockImplementation(() => chunks(streamed));
    const publicInput = { ...options, userId: null, shareSlug: "public:intro-ai" };
    const sent = await service.send(publicInput);
    expect(sent.ok && sent.message.answer.sources.map(s => s.id)).toEqual([1, 2, 3, 4, 5]);
    expect(sent.ok && sent.message.answer.segments[0].sourceIds).toEqual([1, 2, 3, 4, 5]);
    const events = await collect(service, publicInput);
    expect(events.filter(e => e.type === "source")).toHaveLength(5);
    expect(events.filter(e => e.type === "citation").map(e => e.type === "citation" && e.sourceId)).toEqual([1, 2, 3, 4, 5]);
    const searching = events.find(e => e.type === "searching");
    expect(searching?.type === "searching" && Array.from(searching.query)).toHaveLength(201);
    expect(searching?.type === "searching" && searching.query.endsWith("…")).toBe(true);
    // The full answer is still persisted for the owner.
    expect(deps.createLog.mock.calls.at(-1)?.[0]).toBeDefined();
  });

  it("does not limit owner courses or share links", async () => {
    for (const shareSlug of [null, "linear-algebra"]) {
      const { deps, service } = fixture();
      deps.run.mockResolvedValue(many);
      deps.stream.mockImplementation(() => chunks(streamed));
      const input = { ...options, userId: shareSlug ? null : "owner", shareSlug };
      const sent = await service.send(input);
      expect(sent.ok && sent.message.answer.sources).toHaveLength(7);
      const events = await collect(service, input);
      expect(events.filter(e => e.type === "source")).toHaveLength(7);
      expect(events.filter(e => e.type === "citation")).toHaveLength(7);
      const searching = events.find(e => e.type === "searching");
      expect(searching?.type === "searching" && searching.query).toBe(longQuery);
    }
  });
});

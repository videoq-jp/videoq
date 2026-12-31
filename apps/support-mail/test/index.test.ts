import { describe, expect, it, vi } from "vitest";
import type { Env } from "../src/env";
import { headers } from "./headers";

vi.mock("../src/workflow", () => ({ SupportTriageWorkflow: class {} }));
const { handleEmail } = await import("../src/index");

function mail(overrides: { to?: string; from?: string; headers?: Record<string, string>; body?: string } = {}) {
  const events: string[] = [];
  const raw = `Subject: 質問\r\nMessage-ID: <q1@example.com>\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${overrides.body ?? "使い方を教えてください"}\r\n`;
  return {
    events,
    message: {
      from: overrides.from ?? "taro@example.com",
      to: overrides.to ?? "support@videoq.jp",
      headers: headers({ subject: "質問", "message-id": "<q1@example.com>", ...overrides.headers }),
      raw: new Response(raw).body!,
      forward: vi.fn((to: string) => { events.push(`forward:${to}`); return Promise.resolve({} as EmailSendResult); }),
      setReject: vi.fn((reason: string) => { events.push(`reject:${reason}`); }),
    },
  };
}

function environment(create: (options: unknown) => Promise<unknown> = () => Promise.resolve({})) {
  const calls: unknown[] = [];
  const env = {
    SUPPORT_ADDRESS: "support@videoq.jp",
    FORWARD_TO: "owner@example.com",
    TRIAGE_WORKFLOW: { create: (options: unknown) => { calls.push(options); return create(options); } },
  } as unknown as Env;
  return { env, calls };
}

describe("handleEmail", () => {
  it("forwards first, then starts one Workflow keyed by the mail", async () => {
    const { message, events } = mail();
    const { env, calls } = environment(options => { events.push("create"); return Promise.resolve(options); });
    await handleEmail(message as never, env);
    expect(events).toEqual(["forward:owner@example.com", "create"]);
    const options = calls[0] as { id: string; params: { text: string; messageId: string } };
    expect(options.id).toMatch(/^mail-/);
    expect(options.params).toMatchObject({ text: "使い方を教えてください", messageId: "<q1@example.com>" });
  });

  it("resolves the destination from a Secrets Store reference", async () => {
    const { message } = mail();
    const { env } = environment();
    (env as { FORWARD_TO: unknown }).FORWARD_TO = { get: () => Promise.resolve("store@example.com") };
    await handleEmail(message as never, env);
    expect(message.forward).toHaveBeenCalledWith("store@example.com");
  });

  it("rejects other recipients without forwarding", async () => {
    const { message, events } = mail({ to: "random@videoq.jp" });
    await handleEmail(message as never, environment().env);
    expect(events).toEqual(["reject:Unknown recipient"]);
  });

  it("matches the support address case-insensitively", async () => {
    const { message, events } = mail({ to: "Support@VideoQ.jp" });
    await handleEmail(message as never, environment().env);
    expect(events[0]).toBe("forward:owner@example.com");
  });

  it("forwards lists and auto-replies without asking the model", async () => {
    const { message } = mail({ headers: { "auto-submitted": "auto-replied" } });
    const { env, calls } = environment();
    await handleEmail(message as never, env);
    expect(message.forward).toHaveBeenCalledOnce();
    expect(calls).toHaveLength(0);
  });

  it("lets a forwarding failure surface so the sender retries", async () => {
    const { message } = mail();
    message.forward.mockRejectedValueOnce(new Error("temporary"));
    const { env, calls } = environment();
    await expect(handleEmail(message as never, env)).rejects.toThrow("temporary");
    expect(calls).toHaveLength(0);
  });

  it("treats an existing instance as an SMTP retry of handled mail", async () => {
    const { message } = mail();
    const { env } = environment(() => Promise.reject(new Error("Workflow create failed (instance.already_exists)")));
    await expect(handleEmail(message as never, env)).resolves.toBeUndefined();
  });

  it("never fails the delivery because triage could not start", async () => {
    const { message } = mail();
    const { env } = environment(() => Promise.reject(new Error("rate limited")));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(handleEmail(message as never, env)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith("support triage could not start", "rate limited");
    error.mockRestore();
  });
});

import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { stoppedFeatures, requestFeatures } from "../src/lib/feature-kill-switch";
import { migrationPausedResponse } from "../src/lib/migration-traffic";
import type { Bindings } from "../src/types/bindings";

const base = { ENVIRONMENT: "test", CORS_ALLOW_ORIGIN: "https://app.example" } as Bindings;
const uploadRequests: Array<[string, string]> = [
  ["POST", "/api/videos"],
  ["POST", "/api/trpc/videos.requestUpload"],
  ["POST", "/api/trpc/videos.uploadPartUrl"],
  ["POST", "/api/trpc/videos.completeMultipartUpload"],
  ["POST", "/api/trpc/videos.confirmUpload"],
  ["POST", "/api/trpc/videos.list%2Cvideos.requestUpload?batch=1"],
];
const chatRequests: Array<[string, string]> = [
  ["POST", "/api/chat/messages/stream"],
  ["POST", "/api/trpc/chat.send"],
  ["POST", "/api/lti/messages"],
  ["POST", "/api/lti/messages/stream"],
  ["POST", "/api/classroom/messages/stream"],
  ["POST", "/api/lms/native/messages"],
  ["POST", "/api/lms/native/messages/stream"],
];

async function expectPaused(env: Bindings, method: string, path: string, feature: string) {
  const response = await createApp().request(path, { method }, env);
  expect(response.status).toBe(503);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.json();
  expect(body.error.code).toBe("FEATURE_PAUSED");
  expect(body.error.details).toEqual({ feature });
}

async function expectNotPaused(env: Bindings, method: string, path: string) {
  const response = await createApp().request(path, { method }, env);
  if (response.status === 503) expect((await response.json()).error?.code).not.toBe("FEATURE_PAUSED");
}

describe("feature kill switches", () => {
  it.each([undefined, "", " , "])("are off by default (%j)", value => {
    expect(stoppedFeatures({ FEATURE_KILL_SWITCHES: value }).size).toBe(0);
  });

  it("parses known features and fails closed on an unknown token", () => {
    expect([...stoppedFeatures({ FEATURE_KILL_SWITCHES: " upload " })]).toEqual(["upload"]);
    expect([...stoppedFeatures({ FEATURE_KILL_SWITCHES: "upload,chat" })].sort()).toEqual(["chat", "upload"]);
    expect([...stoppedFeatures({ FEATURE_KILL_SWITCHES: "uplaod" })].sort()).toEqual(["chat", "public_chat", "upload", "youtube_import"]);
  });

  it("keeps upload cleanup and reads outside the switch", () => {
    expect(requestFeatures("POST", "/api/trpc/videos.abortUpload").size).toBe(0);
    expect(requestFeatures("GET", "/api/trpc/videos.list").size).toBe(0);
    expect(requestFeatures("GET", "/api/trpc/chat.conversations").size).toBe(0);
  });

  it.each(uploadRequests)("stops upload %s %s when upload is switched off", async (method, path) => {
    await expectPaused({ ...base, FEATURE_KILL_SWITCHES: "upload" }, method, path, "upload");
  });

  it.each(chatRequests)("stops chat %s %s when chat is switched off", async (method, path) => {
    await expectPaused({ ...base, FEATURE_KILL_SWITCHES: "chat" }, method, path, "chat");
  });

  it("keeps chat and other routes running when only upload is stopped", async () => {
    const env = { ...base, FEATURE_KILL_SWITCHES: "upload" };
    for (const [method, path] of chatRequests) await expectNotPaused(env, method, path);
    await expectNotPaused(env, "POST", "/api/trpc/videos.abortUpload");
    expect((await createApp().request("/health", {}, env)).status).toBe(200);
    expect((await createApp().request("/unknown", {}, env)).status).toBe(404);
  });

  it("keeps upload and other routes running when only chat is stopped", async () => {
    const env = { ...base, FEATURE_KILL_SWITCHES: "chat" };
    for (const [method, path] of uploadRequests) await expectNotPaused(env, method, path);
    expect((await createApp().request("/unknown", {}, env)).status).toBe(404);
  });

  it("does not affect any request when unset", async () => {
    for (const [method, path] of [...uploadRequests, ...chatRequests]) await expectNotPaused(base, method, path);
  });
});

describe("preventive application pause", () => {
  it("keeps the MIGRATION_PAUSED contract and adds the preventive reason", async () => {
    const response = await createApp().request("/api/trpc/videos.list", {}, { ...base, MIGRATION_TRAFFIC_STATE: "preventive" });
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("60");
    const body = await response.json();
    expect(body.error.code).toBe("MIGRATION_PAUSED");
    expect(body.error.details).toEqual({ reason: "preventive" });
  });

  it("does not label a database maintenance pause as preventive", async () => {
    const body = await migrationPausedResponse({ MIGRATION_TRAFFIC_STATE: "paused" }).json<{ error: { details?: unknown } }>();
    expect(body.error.details).toBeUndefined();
  });
});

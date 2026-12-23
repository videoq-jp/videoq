import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { csrfOriginCheck } from "../src/middleware/csrf-origin";
import type { AppEnv } from "../src/types/bindings";

function app() {
  const a = new Hono<AppEnv>();
  a.use("*", csrfOriginCheck);
  a.all("*", (c) => c.text("ok"));
  return a;
}
const env = { CORS_ALLOW_ORIGIN: "https://videoq.jp, http://localhost:3000" } as never;
const post = (headers: Record<string, string>) =>
  app().request("https://api.videoq.jp/api/trpc/x", { method: "POST", headers }, env);

describe("csrfOriginCheck", () => {
  it("allows allowlisted and same origins", async () => {
    expect((await post({ origin: "https://videoq.jp" })).status).toBe(200);
    expect((await post({ origin: "http://localhost:3000" })).status).toBe(200);
    expect((await post({ origin: "https://api.videoq.jp" })).status).toBe(200);
  });
  it("rejects foreign and null origins", async () => {
    expect((await post({ origin: "https://evil.example" })).status).toBe(403);
    expect((await post({ origin: "null" })).status).toBe(403);
  });
  it("rejects cross-site without Origin, allows header-less clients", async () => {
    expect((await post({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post({ "sec-fetch-site": "same-origin" })).status).toBe(200);
    expect((await post({})).status).toBe(200);
  });
  it("skips safe methods and explicit credentials", async () => {
    expect((await app().request("https://api.videoq.jp/x", { headers: { origin: "https://evil.example" } }, env)).status).toBe(200);
    expect((await post({ origin: "https://evil.example", authorization: "Bearer t" })).status).toBe(200);
  });
});

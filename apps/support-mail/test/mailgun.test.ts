import { describe, expect, it } from "vitest";
import { MailgunError, isPermanentMailgunError, sendNote } from "../src/mailgun";

const env = { MAILGUN_API_KEY: "key-test", MAILGUN_SENDER_DOMAIN: "mg.example.com" };
const note = { to: "owner@example.com", subject: "s", text: "t", inReplyTo: "<m1@x>", references: "<m0@x>" };

describe("sendNote", () => {
  it("posts a threaded note without tracking", async () => {
    let request: { url: string; init: RequestInit } | undefined;
    await sendNote(env, note, (url, init) => {
      request = { url: url as string, init: init! };
      return Promise.resolve(new Response("{}", { status: 200 }));
    });
    const body = request!.init.body as URLSearchParams;
    expect(request!.url).toBe("https://api.mailgun.net/v3/mg.example.com/messages");
    expect(body.get("from")).toBe("VideoQ Support Bot <noreply@mg.example.com>");
    expect(body.get("h:In-Reply-To")).toBe("<m1@x>");
    expect(body.get("h:References")).toBe("<m0@x> <m1@x>");
    expect(body.get("o:tracking")).toBe("no");
  });

  it("omits threading headers without a Message-ID", async () => {
    let body: URLSearchParams | undefined;
    await sendNote(env, { ...note, inReplyTo: null, references: null }, (_url, init) => {
      body = init!.body as URLSearchParams;
      return Promise.resolve(new Response("{}"));
    });
    expect(body!.has("h:In-Reply-To")).toBe(false);
  });

  it("reports only the status", async () => {
    const error = await sendNote(env, note, () => Promise.resolve(new Response("to owner@example.com", { status: 401 })))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MailgunError);
    expect((error as Error).message).toBe("Mailgun send failed (401)");
  });

  it.each([[400, true], [401, true], [429, false], [500, false]])("status %i permanent=%s", (status, permanent) => {
    expect(isPermanentMailgunError(new MailgunError(status))).toBe(permanent);
  });
});

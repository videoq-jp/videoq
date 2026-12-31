import { describe, expect, it } from "vitest";
import { MAX_BODY_CHARS, htmlToText, instanceId, skipReason, toTriageParams } from "../src/message";

import { headers } from "./headers";
const encode = (text: string) => new TextEncoder().encode(text).buffer;

describe("skipReason", () => {
  it("lets ordinary customer mail through", () => {
    expect(skipReason("taro@example.com", headers({ subject: "質問" }), ["videoq.jp"])).toBeNull();
  });

  it.each([
    ["noreply@videoq.jp", {}, "own-domain"],
    ["bot@mg.videoq.jp", {}, "own-domain"],
    ["MAILER-DAEMON@example.com", {}, "bounce"],
    ["a@example.com", { "auto-submitted": "auto-replied" }, "auto-submitted"],
    ["a@example.com", { precedence: "bulk" }, "bulk"],
    ["a@example.com", { "list-id": "<news.example.com>" }, "list"],
    ["a@example.com", { "list-unsubscribe": "<mailto:x@example.com>" }, "list"],
    ["a@example.com", { "x-autoreply": "yes" }, "auto-reply"],
  ])("skips %s %j", (from, values, reason) => {
    expect(skipReason(from, headers(values), ["videoq.jp"])).toBe(reason);
  });

  it("treats Auto-Submitted: no as human mail", () => {
    expect(skipReason("a@example.com", headers({ "auto-submitted": "no" }), ["videoq.jp"])).toBeNull();
  });

  it("does not mistake a lookalike domain for ours", () => {
    expect(skipReason("a@evilvideoq.jp", headers({}), ["videoq.jp"])).toBeNull();
  });
});

describe("toTriageParams", () => {
  it("decodes an ISO-2022-JP message", async () => {
    // "お問い合わせ" / "解約したいです" in ISO-2022-JP, base64 encoded.
    const raw = [
      "From: Taro <taro@example.com>",
      "To: support@videoq.jp",
      "Subject: =?ISO-2022-JP?B?GyRCJCpMZCQkOWckbyQ7GyhC?=",
      "Message-ID: <abc@example.com>",
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=ISO-2022-JP",
      "Content-Transfer-Encoding: base64",
      "",
      "GyRCMnJMcyQ3JD8kJCRHJDkbKEI=",
      "",
    ].join("\r\n");
    const params = await toTriageParams(encode(raw), "taro@example.com",
      headers({ "message-id": "<abc@example.com>", subject: "ignored" }));
    expect(params.subject).toBe("お問い合わせ");
    expect(params.text).toBe("解約したいです");
    expect(params.messageId).toBe("<abc@example.com>");
  });

  it("falls back to HTML and lists attachments without reading them", async () => {
    const raw = [
      "From: a@example.com",
      "Subject: html",
      "MIME-Version: 1.0",
      'Content-Type: multipart/mixed; boundary="b"',
      "",
      "--b",
      "Content-Type: text/html; charset=utf-8",
      "",
      "<p>Hello&nbsp;<b>there</b></p><script>alert(1)</script>",
      "--b",
      'Content-Type: application/pdf; name="invoice.pdf"',
      'Content-Disposition: attachment; filename="invoice.pdf"',
      "Content-Transfer-Encoding: base64",
      "",
      "JVBERg==",
      "--b--",
      "",
    ].join("\r\n");
    const params = await toTriageParams(encode(raw), "a@example.com", headers({}));
    expect(params.text).toBe("Hello there");
    expect(params.attachments).toEqual(["invoice.pdf"]);
  });

  it("truncates long bodies", async () => {
    const raw = `Subject: long\r\nContent-Type: text/plain\r\n\r\n${"あ".repeat(MAX_BODY_CHARS + 10)}\r\n`;
    const params = await toTriageParams(encode(raw), "a@example.com", headers({}));
    expect(params.text).toHaveLength(MAX_BODY_CHARS);
    expect(params.truncated).toBe(true);
  });

  it("uses envelope headers when the body could not be read", async () => {
    const params = await toTriageParams(null, "a@example.com", headers({ subject: "件名" }));
    expect(params).toMatchObject({ subject: "件名", text: "", attachments: [] });
  });
});

describe("instanceId", () => {
  it("is stable for the same Message-ID and fits the Workflow ID limit", async () => {
    const a = await instanceId({ messageId: "<x@example.com>", from: "a", subject: "s", date: null });
    const b = await instanceId({ messageId: "<x@example.com>", from: "other", subject: "other", date: "d" });
    expect(a).toBe(b);
    expect(a.length).toBeLessThanOrEqual(100);
    expect(a).toMatch(/^mail-[0-9a-f]{48}$/);
  });

  it("falls back to sender, date and subject without a Message-ID", async () => {
    const base = { messageId: null, from: "a@example.com", subject: "s", date: "Thu, 31 Dec 2026" };
    expect(await instanceId(base)).toBe(await instanceId({ ...base }));
    expect(await instanceId(base)).not.toBe(await instanceId({ ...base, subject: "t" }));
  });
});

describe("htmlToText", () => {
  it("does not let nested fragments reassemble into a tag", () => {
    expect(htmlToText("<scr<script>x</script>ipt>alert(1)</script>ok")).not.toMatch(/<\s*script/i);
    expect(htmlToText("<<b>script>alert(1)<</b>/script>")).not.toMatch(/[<>]/);
    expect(htmlToText("<style>p{}</style ><p>本文</p>")).toBe("本文\n");
  });

  it("decodes entities once, after markup is gone", () => {
    expect(htmlToText("<p>a &lt;b&gt; &amp;lt;</p>")).toBe("a <b> &lt;\n");
  });
});

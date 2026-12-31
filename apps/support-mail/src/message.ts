import PostalMime from "postal-mime";

/** Upper bound for the body handed to the model and stored in Workflow params. */
export const MAX_BODY_CHARS = 16_000;

export type TriageParams = {
  messageId: string | null;
  references: string | null;
  from: string;
  subject: string;
  date: string | null;
  text: string;
  truncated: boolean;
  attachments: string[];
};

type HeaderSource = { get(name: string): string | null };

/** Mail that must never reach the model: loops, bounces, lists and our own senders. */
export function skipReason(from: string, headers: HeaderSource, ownDomains: readonly string[]): string | null {
  const sender = from.trim().toLowerCase();
  const domain = sender.split("@").pop() ?? "";
  if (ownDomains.some(own => domain === own || domain.endsWith(`.${own}`))) return "own-domain";
  if (/^(mailer-daemon|postmaster)@/.test(sender)) return "bounce";
  const autoSubmitted = headers.get("auto-submitted")?.trim().toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") return "auto-submitted";
  if (/^(bulk|list|junk|auto_reply)$/i.test(headers.get("precedence")?.trim() ?? "")) return "bulk";
  if (headers.get("list-id") || headers.get("list-unsubscribe")) return "list";
  if (headers.get("x-autoreply") || headers.get("x-autorespond")) return "auto-reply";
  return null;
}

function truncate(text: string): { text: string; truncated: boolean } {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  return normalized.length > MAX_BODY_CHARS
    ? { text: normalized.slice(0, MAX_BODY_CHARS), truncated: true }
    : { text: normalized, truncated: false };
}

/** Apply a removal until it no longer changes the text, so nested fragments cannot reassemble. */
function removeUntilStable(text: string, pattern: RegExp): string {
  let current = text;
  for (;;) {
    const next = current.replace(pattern, "");
    if (next === current) return next;
    current = next;
  }
}

/**
 * Plain text for the model and a text/plain note; the result is never rendered
 * as HTML. Tags are stripped repeatedly, and angle brackets left over from
 * broken markup are dropped before entities are decoded.
 */
export function htmlToText(html: string): string {
  let text = removeUntilStable(html, /<(script|style)\b[\s\S]*?<\/\1\s*>/gi);
  text = text.replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6])\s*>/gi, "\n");
  text = removeUntilStable(text, /<[^<>]*>/g).replace(/[<>]/g, "");
  return text
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n");
}

/** Parse the buffered MIME message. Headers come from the envelope when parsing fails. */
export async function toTriageParams(raw: ArrayBuffer | null, from: string, headers: HeaderSource): Promise<TriageParams> {
  const base = {
    messageId: headers.get("message-id")?.trim() || null,
    references: headers.get("references")?.trim() || null,
    from,
    subject: headers.get("subject")?.trim() || "(件名なし)",
    date: headers.get("date")?.trim() || null,
  };
  if (!raw) return { ...base, text: "", truncated: false, attachments: [] };
  const parsed = await PostalMime.parse(raw);
  const body = truncate(parsed.text?.trim() ? parsed.text : htmlToText(parsed.html ?? ""));
  return {
    ...base,
    subject: parsed.subject?.trim() || base.subject,
    ...body,
    attachments: parsed.attachments.map(a => a.filename || a.mimeType).slice(0, 20),
  };
}

/** A Workflow instance ID derived from the message, so SMTP retries map to one instance. */
export async function instanceId(params: Pick<TriageParams, "messageId" | "from" | "subject" | "date">): Promise<string> {
  const key = params.messageId ?? `${params.from}\n${params.date ?? ""}\n${params.subject}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
  return `mail-${hex.slice(0, 48)}`;
}

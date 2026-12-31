const MAILGUN_TIMEOUT_MS = 15_000;

export type Note = {
  to: string;
  subject: string;
  text: string;
  /** Message-ID of the original mail, so Gmail threads the note with it. */
  inReplyTo: string | null;
  references: string | null;
};

export class MailgunError extends Error {
  constructor(readonly status: number) {
    super(`Mailgun send failed (${status})`);
  }
}

/** 4xx other than rate limiting will not succeed on retry. */
export function isPermanentMailgunError(error: unknown): boolean {
  return error instanceof MailgunError && error.status >= 400 && error.status < 500 && error.status !== 429;
}

export async function sendNote(
  env: { MAILGUN_API_KEY: string; MAILGUN_SENDER_DOMAIN: string },
  note: Note,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const domain = env.MAILGUN_SENDER_DOMAIN.trim();
  const body = new URLSearchParams({
    from: `VideoQ Support Bot <noreply@${domain}>`,
    to: note.to,
    subject: note.subject,
    text: note.text,
    "o:tracking": "no",
  });
  if (note.inReplyTo) {
    body.set("h:In-Reply-To", note.inReplyTo);
    body.set("h:References", [note.references, note.inReplyTo].filter(Boolean).join(" "));
  }
  const res = await fetcher(`https://api.mailgun.net/v3/${domain}/messages`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`api:${env.MAILGUN_API_KEY}`)}` },
    body,
    signal: AbortSignal.timeout(MAILGUN_TIMEOUT_MS),
  });
  // The response can echo addresses; only the status is needed for diagnosis.
  await res.body?.cancel();
  if (!res.ok) throw new MailgunError(res.status);
}

import { requireFeature } from "./deployment";
import type { Bindings } from "../types/bindings";
import { deadlineSignal } from "./request-timeout";

const MAILGUN_TIMEOUT_MS = 15_000;

export interface SendMailOptions {
  /**
   * "invitation" may use Cloudflare Email Service when
   * `INVITATION_EMAIL_TRANSPORT` is "cloudflare". Everything else, including
   * sign-in and verification mail, stays on Mailgun while Email Sending is beta.
   */
  purpose?: "invitation";
}

/** Transactional email via Mailgun, or Cloudflare Email Service for opted-in purposes. */
export async function sendMail(
  env: Bindings,
  toEmail: string,
  subject: string,
  lines: string[],
  options: SendMailOptions = {},
): Promise<void> {
  requireFeature(env, "emailDelivery");
  if (options.purpose === "invitation" && env.INVITATION_EMAIL_TRANSPORT === "cloudflare") {
    return sendViaCloudflare(env, toEmail, subject, lines);
  }
  return sendViaMailgun(env, toEmail, subject, lines);
}

async function sendViaMailgun(
  env: Bindings,
  toEmail: string,
  subject: string,
  lines: string[],
): Promise<void> {
  const apiKey = env.MAILGUN_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      env.ENVIRONMENT === "production"
        ? "MAILGUN_API_KEY is required for production email delivery"
        : "MAILGUN_API_KEY is required for email delivery",
    );
  }
  const domain = (env.MAILGUN_SENDER_DOMAIN || "mg.videoq.jp").trim();

  const from = env.DEFAULT_FROM_EMAIL ?? `noreply@${domain}`;
  const body = new URLSearchParams({
    from: `VideoQ <${from}>`,
    to: toEmail,
    subject,
    text: lines.join("\n"),
  });
  const auth = btoa(`api:${apiKey}`);
  const res = await fetch(`https://api.mailgun.net/v3/${domain}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    signal: deadlineSignal(MAILGUN_TIMEOUT_MS),
  });
  // 本文は宛先や差出人を含みうるうえ、そのまま last_error として永続化される。
  // 障害切り分けに要るのはステータスなので、本文は捨てる。
  await res.body?.cancel();
  if (!res.ok) {
    throw new Error(`Mailgun send failed (${res.status})`);
  }
}

async function sendViaCloudflare(
  env: Bindings,
  toEmail: string,
  subject: string,
  lines: string[],
): Promise<void> {
  const binding = env.INVITATION_EMAIL;
  const from = env.INVITATION_EMAIL_FROM?.trim();
  if (!binding || !from) {
    throw new Error(
      "INVITATION_EMAIL binding and INVITATION_EMAIL_FROM are required for Cloudflare email delivery",
    );
  }
  try {
    await binding.send({
      to: toEmail,
      from: { email: from, name: "VideoQ" },
      subject,
      text: lines.join("\n"),
    });
  } catch (error) {
    // バインディングのエラーは E_* コードを持つ。メッセージは宛先や本文（招待
    // トークンを含む）を含みうるので、コードだけを残す。
    const code = (error as { code?: unknown } | null)?.code;
    const safeCode = typeof code === "string" && /^E_[A-Z_]+$/.test(code) ? code : "unknown";
    // eslint-disable-next-line preserve-caught-error -- The binding error can echo the recipient and the invitation token.
    throw new Error(`Cloudflare email send failed (${safeCode})`);
  }
}

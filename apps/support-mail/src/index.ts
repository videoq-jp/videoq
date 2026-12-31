import { secret, type Env } from "./env";
import { instanceId, skipReason, toTriageParams } from "./message";

export { SupportTriageWorkflow } from "./workflow";

const OWN_DOMAINS = ["videoq.jp"] as const;

export type InboundMail = Pick<ForwardableEmailMessage, "from" | "to" | "headers" | "raw" | "forward" | "setReject">;

export async function handleEmail(message: InboundMail, env: Env): Promise<void> {
  if (message.to.toLowerCase() !== env.SUPPORT_ADDRESS.toLowerCase()) {
    message.setReject("Unknown recipient");
    return;
  }
  // Deliver the original first. A failure propagates as a transient SMTP error,
  // so the sender retries instead of the mail being dropped.
  await message.forward(await secret(env.FORWARD_TO, "FORWARD_TO"));

  // Nothing after this point may throw: a thrown error would make the sender
  // retry and forward the same mail again. Keep this short; work passed to
  // ctx.waitUntil() would also delay the SMTP reply.
  try {
    const skip = skipReason(message.from, message.headers, OWN_DOMAINS);
    if (skip) {
      console.log("support mail forwarded without triage", skip);
      return;
    }
    let raw: ArrayBuffer | null = null;
    try {
      raw = await new Response(message.raw).arrayBuffer();
    } catch {
      raw = null;
    }
    let params;
    try {
      params = await toTriageParams(raw, message.from, message.headers);
    } catch {
      params = await toTriageParams(null, message.from, message.headers);
    }
    await env.TRIAGE_WORKFLOW.create({ id: await instanceId(params), params });
  } catch (error) {
    const text = error instanceof Error ? error.message : "unknown";
    // An SMTP retry of a mail we already handled: the instance exists.
    if (text.includes("(instance.already_exists)")) return;
    console.error("support triage could not start", text);
  }
}

export default {
  email: (message, env) => handleEmail(message, env),
} satisfies ExportedHandler<Env>;

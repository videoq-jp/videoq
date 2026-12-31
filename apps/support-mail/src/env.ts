import type { TriageParams } from "./message";

/** Production binds secrets by reference from Secrets Store; local dev uses plain strings. */
export type SecretValue = string | SecretsStoreSecret;

export type Env = {
  AI: Ai;
  TRIAGE_WORKFLOW: Workflow<TriageParams>;
  SUPPORT_ADDRESS: string;
  SUPPORT_LLM_MODEL: string;
  MAILGUN_SENDER_DOMAIN: string;
  /** Verified Email Routing destination. Secret: it is a private address. */
  FORWARD_TO: SecretValue;
  MAILGUN_API_KEY: SecretValue;
};

export async function secret(value: SecretValue | undefined, name: string): Promise<string> {
  const resolved = typeof value === "string" ? value : await value?.get();
  if (!resolved?.trim()) throw new Error(`${name} is not configured`);
  return resolved.trim();
}

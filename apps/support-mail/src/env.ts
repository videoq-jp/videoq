import type { TriageParams } from "./message";

export type Env = {
  AI: Ai;
  TRIAGE_WORKFLOW: Workflow<TriageParams>;
  SUPPORT_ADDRESS: string;
  SUPPORT_LLM_MODEL: string;
  MAILGUN_SENDER_DOMAIN: string;
  /** Verified Email Routing destination. Secret: it is a private address. */
  FORWARD_TO: string;
  MAILGUN_API_KEY: string;
};

import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";
import { secret, type Env } from "./env";
import { isPermanentMailgunError, sendNote } from "./mailgun";
import type { TriageParams } from "./message";
import { buildNote, draftTriage, fallbackTriage } from "./pipeline";
import type { Triage } from "./triage";

/**
 * Each step's result is persisted, so a retry after the note was sent does not
 * call the model or Mailgun again. The instance ID is derived from the mail.
 */
export class SupportTriageWorkflow extends WorkflowEntrypoint<Env, TriageParams> {
  async run(event: WorkflowEvent<TriageParams>, step: WorkflowStep): Promise<void> {
    const params = event.payload;
    let triage: Triage;
    try {
      triage = await step.do("draft", {
        retries: { limit: 3, delay: "30 seconds", backoff: "exponential" },
        timeout: "2 minutes",
      }, () => draftTriage(params, this.env.SUPPORT_LLM_MODEL,
        (model, input) => this.env.AI.run(model as keyof AiModels, input as never)));
    } catch (error) {
      console.error("support triage draft failed", error instanceof Error ? error.message : "unknown");
      triage = fallbackTriage();
    }
    await step.do("notify", {
      retries: { limit: 8, delay: "1 minute", backoff: "exponential" },
      timeout: "1 minute",
    }, async () => {
      try {
        const config = {
          MAILGUN_API_KEY: await secret(this.env.MAILGUN_API_KEY, "MAILGUN_API_KEY"),
          MAILGUN_SENDER_DOMAIN: this.env.MAILGUN_SENDER_DOMAIN,
        };
        await sendNote(config, buildNote(await secret(this.env.FORWARD_TO, "FORWARD_TO"), params, triage));
      } catch (error) {
        if (isPermanentMailgunError(error)) throw new NonRetryableError((error as Error).message);
        throw error;
      }
    });
  }
}

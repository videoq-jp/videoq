import { z } from "zod";
import { executeExternalEvidenceTool } from '../../integrations/external-evidence';
import type { ToolActorContext } from "../../tools/management";
import { createEvidenceSession } from "../../tools/session";
import type { ToolDefinition } from "../../tools/definition";

/**
 * Each external call opens its own execution scope, so per-scope call and image
 * counts in the internal descriptions reset on every call. The limits that do
 * persist across calls are the account's weighted evidence rate limit and AI
 * usage quota, which return rate_limited / quota_exceeded results.
 */
const EXTERNAL_LIMITS = "For external callers each call is a separate execution scope: the per-scope call and image limits above restart on every call and are not a total across calls. Across calls, the account's evidence rate limit (visual calls cost more than subtitle reads) and AI usage quota apply; a rate_limited result includes retry_after_seconds.";
/**
 * External clients pay for every returned token in their own context; the
 * internal answer agent keeps the larger default it was tuned with.
 */
export const EXTERNAL_DEFAULT_SEARCH_RESULTS = 10;
const EXTERNAL_SEARCH_DEFAULT = `For external callers, max_results defaults to ${EXTERNAL_DEFAULT_SEARCH_RESULTS} when omitted.`;
const EXTERNAL_BUDGET = {
  scope: "this_call_only",
  note: "Remaining counts are not reported to external callers because each call starts a new scope. Account rate limits and AI usage quota apply across calls.",
};

/** Per-scope remaining counts would read as a total across calls; replace them. */
export function withExternalBudget<T>(value: T): T {
  if (!value || typeof value !== "object" || !("budget" in value)) return value;
  return { ...value, budget: EXTERNAL_BUDGET };
}

/** External callers select a course; the server derives owner and allowed videos. */
export function createExternalEvidenceTools(ctx: ToolActorContext) {
  const templates = createEvidenceSession(ctx.env, { ownerUserId: ctx.userId, videoIds: [], courseId: 1 }, new AbortController().signal);
  const definitions: ToolDefinition[] = templates.tools.map(template => {
    const schema = template.schema.extend({ course_id: z.number().int().positive().safe() }).strict();
    return {
      name: template.name,
      description: `${template.description} External callers must provide course_id from list_courses. ${template.name === "search_scenes" ? `${EXTERNAL_SEARCH_DEFAULT} ` : ""}${EXTERNAL_LIMITS}`,
      schema,
      async invoke(input, execution) {
        const parsed = schema.parse(input);
        const course_id = z.number().int().positive().safe().parse(parsed.course_id);
        const { course_id: _courseId, ...rest } = parsed;
        const args = template.name === "search_scenes" && rest.max_results === undefined
          ? { ...rest, max_results: EXTERNAL_DEFAULT_SEARCH_RESULTS } : rest;
        return withExternalBudget(await executeExternalEvidenceTool(ctx.env, ctx.userId, course_id, template.name, args, execution));
      },
    };
  });
  return definitions;
}

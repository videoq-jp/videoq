/** Operator configuration only. Invalid nonempty values stop traffic too.
 * This rejects NEW work; it does not prove existing invocations are drained.
 * `preventive` is the value used for a vulnerability-driven preventive stop
 * (docs/operations/preventive-stop.md). It pauses exactly like any other
 * non-running value and only adds `details.reason` so the web can say so. */
export function applicationTrafficPaused(env: { MIGRATION_TRAFFIC_STATE?: string }): boolean {
  return env.MIGRATION_TRAFFIC_STATE !== undefined && env.MIGRATION_TRAFFIC_STATE !== "running";
}

export function migrationPausedResponse(env?: { MIGRATION_TRAFFIC_STATE?: string }): Response {
  const error = env?.MIGRATION_TRAFFIC_STATE === "preventive"
    ? { code: "MIGRATION_PAUSED", message: "Service temporarily stopped as a security precaution.", details: { reason: "preventive" } }
    : { code: "MIGRATION_PAUSED", message: "Service temporarily unavailable for database maintenance." };
  return Response.json({ error }, {
    status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" },
  });
}

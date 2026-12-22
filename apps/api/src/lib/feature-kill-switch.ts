/**
 * Per-feature kill switches for a preventive stop (docs/operations/preventive-stop.md).
 *
 * Operator configuration only: `FEATURE_KILL_SWITCHES` is a comma-separated list
 * such as `upload` or `upload,chat`. `youtube_import` stops new YouTube imports and
 * manual YouTube retries, which spend TranscriptAPI requests (#2174). Unset or empty keeps every feature running
 * (default off). An unknown token stops every switchable feature, so a typo made
 * during an incident fails closed instead of silently leaving a feature open.
 * This rejects NEW work only; it does not revoke issued upload URLs or cancel a
 * chat answer that is already streaming.
 */
/** `public_chat` stops public-course answers only; it is enforced where the course is resolved (#2177). */
export const KILL_SWITCH_FEATURES = ["upload", "chat", "youtube_import", "public_chat"] as const;
export type KillSwitchFeature = (typeof KILL_SWITCH_FEATURES)[number];

export function stoppedFeatures(env: { FEATURE_KILL_SWITCHES?: string }): Set<KillSwitchFeature> {
  const tokens = (env.FEATURE_KILL_SWITCHES ?? "").split(",").map(token => token.trim()).filter(Boolean);
  const stopped = new Set<KillSwitchFeature>();
  for (const token of tokens) {
    if ((KILL_SWITCH_FEATURES as readonly string[]).includes(token)) stopped.add(token as KillSwitchFeature);
    else return new Set(KILL_SWITCH_FEATURES);
  }
  return stopped;
}

const UPLOAD_PROCEDURES = new Set([
  "videos.requestUpload", "videos.uploadPartUrl", "videos.completeMultipartUpload", "videos.confirmUpload",
]);
const CHAT_PROCEDURES = new Set(["chat.send"]);
const YOUTUBE_IMPORT_PROCEDURES = new Set(["videos.createYoutube", "videos.retryYoutube"]);

/** Which switchable feature a request starts, if any. Cleanup (abortUpload) and reads stay available. */
export function requestFeatures(method: string, path: string): Set<KillSwitchFeature> {
  const found = new Set<KillSwitchFeature>();
  const upper = method.toUpperCase();
  if (upper === "POST" && /^\/api\/videos\/?$/.test(path)) found.add("upload");
  if (upper === "POST" && /^\/api\/chat\/messages\/stream\/?$/.test(path)) found.add("chat");
  // LTI, Google Classroom and Moodle-native learning surfaces share mountLearningRoutes' chat endpoints.
  if (upper === "POST" && /^\/api\/(lti|classroom|lms\/native)\/messages(\/stream)?\/?$/.test(path)) found.add("chat");
  const trpc = /^\/api\/trpc\/([^/]+)$/.exec(path);
  if (trpc) {
    for (const raw of decodeURIComponent(trpc[1]).split(",")) {
      if (UPLOAD_PROCEDURES.has(raw)) found.add("upload");
      if (CHAT_PROCEDURES.has(raw)) found.add("chat");
      if (YOUTUBE_IMPORT_PROCEDURES.has(raw)) found.add("youtube_import");
    }
  }
  return found;
}

export function featurePausedResponse(feature: KillSwitchFeature): Response {
  return Response.json({
    error: {
      code: "FEATURE_PAUSED",
      message: "This feature is temporarily stopped as a precaution.",
      details: { feature },
    },
  }, { status: 503, headers: { "Retry-After": "300", "Cache-Control": "no-store" } });
}

/** Returns the 503 response when the request needs a stopped feature. */
export function featureKillSwitchResponse(env: { FEATURE_KILL_SWITCHES?: string }, method: string, path: string): Response | null {
  const stopped = stoppedFeatures(env);
  if (stopped.size === 0) return null;
  for (const feature of requestFeatures(method, path)) {
    if (stopped.has(feature)) return featurePausedResponse(feature);
  }
  return null;
}

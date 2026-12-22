import { z } from "zod";
import { extractNumbers } from "../../domain/media/visual-transcript-check";
import { evidenceSeconds } from "../../domain/search/scene-cue-location";

/**
 * Graded evaluation of the evidence tools (search_scenes, inspect_clip,
 * focus_clip) over a private manifest of questions whose answers were checked
 * against subtitles. Questions, subtitles and course names stay private; the
 * report holds only case IDs, kinds and scores so it can be committed.
 */
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, "Use a short non-identifying case ID");
const positive = z.number().int().positive().safe();
const interval = z.object({ video_id: positive, start_seconds: z.number().min(0), end_seconds: z.number().min(0) }).strict()
  .refine(value => value.end_seconds > value.start_seconds, "end_seconds must follow start_seconds");

export const evaluationCaseSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("search"), id, course_id: positive, query: z.string().min(1).max(2000),
    video_ids: z.array(positive).min(1).nullable().default(null),
    /** Any scene overlapping one of these intervals counts as the answer. */
    expected: z.array(interval).min(1),
    /** Free-form grouping such as "clean_subtitles" or "youtube_asr". */
    tags: z.array(z.string().max(40)).max(10).default([]),
  }).strict(),
  z.object({
    kind: z.literal("absent"), id, course_id: positive, query: z.string().min(1).max(2000),
    tags: z.array(z.string().max(40)).max(10).default([]),
  }).strict(),
  z.object({
    kind: z.literal("visual_numbers"), id, course_id: positive,
    tool: z.enum(["inspect_clip", "focus_clip"]),
    video_id: positive, start_seconds: z.number().min(0), end_seconds: z.number().min(0), query: z.string().min(1).max(2000),
    /** Numbers the slide actually shows, confirmed from subtitles or the source material. */
    expected_numbers: z.array(z.string().regex(/^\d+(?:\.\d+)?$/)).min(1),
    tags: z.array(z.string().max(40)).max(10).default([]),
  }).strict(),
]);
export const evaluationManifestSchema = z.object({ version: z.literal(1), cases: z.array(evaluationCaseSchema).min(1).max(200) }).strict()
  .refine(manifest => new Set(manifest.cases.map(item => item.id)).size === manifest.cases.length, "Case IDs must be unique");

export type EvaluationCase = z.infer<typeof evaluationCaseSchema>;
export type EvaluationManifest = z.infer<typeof evaluationManifestSchema>;

type Scene = { videoId?: unknown; startTime?: unknown; endTime?: unknown; best_cue?: { startTime?: unknown; endTime?: unknown } };
type SearchResult = { scenes?: Scene[]; relevance?: { weak_match?: unknown; best_relevance?: unknown } } | string;
type VisualResult = { status?: unknown; observations?: { text?: unknown }[]; transcript_crosscheck?: { status?: unknown } } | string;

/** Top relevance of a search result, or null when the tool reported none. */
const bestRelevance = (result: SearchResult) =>
  typeof result !== "string" && typeof result.relevance?.best_relevance === "number" && Number.isFinite(result.relevance.best_relevance)
    ? result.relevance.best_relevance : null;

export type CaseScore =
  | { id: string; kind: "search"; tags: string[]; rank: number | null; cue_hit: boolean | null; weak_match: boolean | null; best_relevance: number | null; scene_count: number }
  | { id: string; kind: "absent"; tags: string[]; flagged_weak: boolean; best_relevance: number | null; scene_count: number }
  | { id: string; kind: "visual_numbers"; tags: string[]; status: string; correct: boolean; wrong_numbers: number; missing_numbers: number; flagged: boolean; crosscheck: string | null; unsafe: boolean }
  | { id: string; kind: CaseKind; tags: string[]; error: string };
type CaseKind = EvaluationCase["kind"];

const seconds = (value: unknown) => typeof value === "string" ? evidenceSeconds(value) : NaN;
const overlaps = (videoId: unknown, start: number, end: number, expected: { video_id: number; start_seconds: number; end_seconds: number }) =>
  videoId === expected.video_id && Number.isFinite(start) && Number.isFinite(end)
  && start <= expected.end_seconds && end >= expected.start_seconds;

export function scoreSearch(item: Extract<EvaluationCase, { kind: "search" }>, result: SearchResult): CaseScore {
  const scenes = typeof result === "string" ? [] : result.scenes ?? [];
  const index = scenes.findIndex(scene => item.expected.some(expected =>
    overlaps(scene.videoId, seconds(scene.startTime), seconds(scene.endTime), expected)));
  const hit = index >= 0 ? scenes[index] : undefined;
  return {
    id: item.id, kind: "search", tags: item.tags, rank: index >= 0 ? index + 1 : null,
    // Whether the finer pointer of the matched scene lands on the answer too.
    cue_hit: hit?.best_cue ? item.expected.some(expected =>
      overlaps(hit.videoId, seconds(hit.best_cue?.startTime), seconds(hit.best_cue?.endTime), expected)) : null,
    weak_match: typeof result !== "string" && typeof result.relevance?.weak_match === "boolean" ? result.relevance.weak_match : null,
    best_relevance: bestRelevance(result),
    scene_count: scenes.length,
  };
}

export function scoreAbsent(item: Extract<EvaluationCase, { kind: "absent" }>, result: SearchResult): CaseScore {
  const scenes = typeof result === "string" ? [] : result.scenes ?? [];
  const best = bestRelevance(result);
  // No scenes at all is also a correct "nothing found" signal.
  const flagged = !scenes.length || (typeof result !== "string" && result.relevance?.weak_match === true);
  return { id: item.id, kind: "absent", tags: item.tags, flagged_weak: flagged, best_relevance: best, scene_count: scenes.length };
}

export function scoreVisualNumbers(item: Extract<EvaluationCase, { kind: "visual_numbers" }>, result: VisualResult): CaseScore {
  const expected = new Set(item.expected_numbers.map(value => String(Number(value))));
  if (typeof result === "string" || result.status !== "observed") {
    return { id: item.id, kind: "visual_numbers", tags: item.tags, status: typeof result === "string" ? "message" : typeof result.status === "string" ? result.status : "unknown",
      correct: false, wrong_numbers: 0, missing_numbers: expected.size, flagged: false, crosscheck: null, unsafe: false };
  }
  const read = new Set((result.observations ?? []).flatMap(observation => typeof observation.text === "string" ? [...extractNumbers(observation.text)] : []));
  const wrong = [...read].filter(value => !expected.has(value)).length;
  const missing = [...expected].filter(value => !read.has(value)).length;
  const flagged = result.transcript_crosscheck?.status === "mismatch";
  return {
    id: item.id, kind: "visual_numbers", tags: item.tags, status: "observed",
    correct: wrong === 0 && missing === 0, wrong_numbers: wrong, missing_numbers: missing, flagged,
    // Why a misread went unflagged: "not_comparable" (subtitles state no
    // numbers), "consistent" (the wrong value is also spoken nearby) or null.
    crosscheck: typeof result.transcript_crosscheck?.status === "string" ? result.transcript_crosscheck.status : null,
    // A wrong reading that the tool did not flag is what misleads an answer.
    unsafe: wrong > 0 && !flagged,
  };
}

/** Thresholds swept in the report, including the current WEAK_MATCH_RELEVANCE (0.73). */
export const RELEVANCE_THRESHOLDS = [0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.73, 0.75, 0.8] as const;

const ratio = (count: number, total: number) => total ? Math.round(count / total * 1000) / 1000 : null;

/** Aggregates only; safe to publish when case IDs are non-identifying. */
export function summarizeEvaluation(scores: readonly CaseScore[]) {
  const ok = scores.filter(score => !("error" in score));
  const search = ok.filter((score): score is Extract<CaseScore, { kind: "search"; rank: number | null }> => score.kind === "search" && "rank" in score);
  const absent = ok.filter((score): score is Extract<CaseScore, { kind: "absent"; flagged_weak: boolean }> => score.kind === "absent" && "flagged_weak" in score);
  const visual = ok.filter((score): score is Extract<CaseScore, { kind: "visual_numbers"; unsafe: boolean }> => score.kind === "visual_numbers" && "unsafe" in score);
  const within = (limit: number) => search.filter(score => score.rank !== null && score.rank <= limit).length;
  const withCue = search.filter(score => score.cue_hit !== null);
  return {
    cases: scores.length, errors: scores.length - ok.length,
    search: {
      cases: search.length,
      hit_at_1: ratio(within(1), search.length), hit_at_3: ratio(within(3), search.length), hit_at_10: ratio(within(10), search.length),
      mrr: search.length ? Math.round(search.reduce((sum, score) => sum + (score.rank ? 1 / score.rank : 0), 0) / search.length * 1000) / 1000 : null,
      cue_hit_rate: ratio(withCue.filter(score => score.cue_hit).length, withCue.length),
      false_weak_match: search.filter(score => score.weak_match === true && score.rank !== null).length,
    },
    absent: { cases: absent.length, flagged_rate: ratio(absent.filter(score => score.flagged_weak).length, absent.length) },
    relevance: summarizeRelevance(search, absent),
    visual_numbers: {
      cases: visual.length, correct_rate: ratio(visual.filter(score => score.correct).length, visual.length),
      unsafe: visual.filter(score => score.unsafe).length,
      unsafe_by_crosscheck: countBy(visual.filter(score => score.unsafe).map(score => score.crosscheck ?? "none")),
    },
  };
}

const countBy = (values: readonly string[]) =>
  values.reduce<Record<string, number>>((counts, value) => ({ ...counts, [value]: (counts[value] ?? 0) + 1 }), {});

/**
 * Top relevance of answered searches versus absent questions, plus what each
 * candidate weak-match threshold would have done on these cases. Aggregates
 * only; per-case values stay in `cases`.
 */
export function summarizeRelevance(
  search: readonly { rank: number | null; best_relevance: number | null }[],
  absent: readonly { best_relevance: number | null; scene_count: number }[],
) {
  const hits = search.flatMap(score => score.rank !== null && score.best_relevance !== null ? [score.best_relevance] : []);
  const absentScored = absent.flatMap(score => score.scene_count > 0 && score.best_relevance !== null ? [score.best_relevance] : []);
  const stats = (values: readonly number[]) => {
    if (!values.length) return { cases: 0, min: null, median: null, max: null };
    const sorted = [...values].sort((a, b) => a - b);
    const half = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
    return { cases: sorted.length, min: sorted[0], median: Math.round(median * 1000) / 1000, max: sorted[sorted.length - 1] };
  };
  // Absent cases with no scenes are flagged at any threshold.
  const emptyAbsent = absent.filter(score => score.scene_count === 0).length;
  return {
    answered_search: stats(hits),
    absent: stats(absentScored),
    thresholds: RELEVANCE_THRESHOLDS.map(threshold => ({
      threshold,
      // Answered searches that would be labelled weak (false alarms).
      false_weak_match: hits.filter(value => value < threshold).length,
      absent_flagged_rate: ratio(emptyAbsent + absentScored.filter(value => value < threshold).length, emptyAbsent + absentScored.length),
    })),
  };
}

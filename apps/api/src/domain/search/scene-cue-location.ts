import { iterSrtCues } from "@videoq/domain/transcript";

/**
 * Search scenes are often 60-120 second chunks. Within such a chunk, point at
 * the original subtitle cue that shares the most character bigrams with the
 * query, so callers can cite a time within seconds without another tool call.
 * Lexical only: a paraphrased query can miss the right cue, so this is a hint
 * and read_video_window remains the way to confirm.
 */
export type LocatedCue = { startTime: string; endTime: string; text: string; match_score: number };

/** Below this Dice overlap the best cue is not meaningfully closer than its neighbours. */
const MIN_MATCH_SCORE = 0.1;
const MAX_CUE_TEXT = 300;

function bigrams(text: string): Set<string> {
  const normalized = text.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}\p{Z}\s]/gu, "");
  const grams = new Set<string>();
  for (let i = 0; i < normalized.length - 1; i++) grams.add(normalized.slice(i, i + 2));
  return grams;
}

/** Search timestamps may omit milliseconds ("00:01:30"). */
export function evidenceSeconds(time: string): number {
  const match = /^(\d+):([0-5]\d):([0-5]\d)(?:[,.](\d{3}))?$/.exec(time);
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4] ?? 0) / 1000 : NaN;
}

export function locateBestCue(transcript: string, startSeconds: number, endSeconds: number, query: string): LocatedCue | null {
  if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds < startSeconds) return null;
  const wanted = bigrams(query);
  if (!wanted.size) return null;
  let best: LocatedCue | null = null;
  for (const cue of iterSrtCues(transcript)) {
    // Cue order is not guaranteed in stored transcripts; scan them all.
    if (!cue || cue.endSeconds < startSeconds || cue.startSeconds > endSeconds) continue;
    const grams = bigrams(cue.text);
    if (!grams.size) continue;
    let shared = 0;
    for (const gram of wanted) if (grams.has(gram)) shared++;
    const score = 2 * shared / (wanted.size + grams.size);
    if (score >= MIN_MATCH_SCORE && (!best || score > best.match_score)) {
      best = { startTime: cue.startTime, endTime: cue.endTime, text: cue.text.slice(0, MAX_CUE_TEXT), match_score: Math.round(score * 100) / 100 };
    }
  }
  return best;
}

/**
 * Cosine-similarity floor below which even the best hit is reported as a weak
 * match. Calibrated on the graded evaluation set (#1995, 2026-12-11): answered
 * searches had a best relevance of 0.748 or more, and questions outside the
 * course 0.716 or less. Absolute similarity depends on the embedding model, so
 * recalibrate when the model changes. This stays advisory: the sample is small
 * and the margin narrow.
 */
export const WEAK_MATCH_RELEVANCE = 0.73;

export type SceneRelevanceSummary = {
  best_relevance: number;
  weak_match: boolean;
  note: string;
};

export const roundRelevance = (value: number) => Math.round(value * 1000) / 1000;

/** Undefined when the store reported no scores (legacy or mocked stores). */
export function summarizeSceneRelevance(scores: readonly (number | undefined)[]): SceneRelevanceSummary | undefined {
  const known = scores.filter((score): score is number => typeof score === "number" && Number.isFinite(score));
  if (!known.length) return undefined;
  const best = roundRelevance(Math.max(...known));
  const weak = best < WEAK_MATCH_RELEVANCE;
  return {
    best_relevance: best, weak_match: weak,
    note: weak
      ? "Even the closest scenes are only weakly related to this query. They may not address it; do not present them as an answer without checking. This search alone does not establish that the topic is absent from the course."
      : "relevance is cosine similarity between the query and each scene (higher is closer). Compare scenes within this result; absolute values depend on the embedding model.",
  };
}

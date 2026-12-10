/**
 * Provisional cosine-similarity floor below which even the best hit is
 * reported as a weak match. Absolute similarity depends on the embedding model,
 * so this is advisory: calibrate it with the graded evaluation set (#1986)
 * before relying on it more strongly.
 */
export const WEAK_MATCH_RELEVANCE = 0.5;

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

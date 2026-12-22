import { z } from "zod";
import { defineTool } from "./definition";
import { createSceneSearchService } from "../features/evidence/scene-search-service";
import type { SceneSearch } from "../repositories/vector-repository";
import { DEFAULT_SCENE_SEARCH_RESULTS } from "../domain/search/scene-retrieval";

export { MAX_SCENE_SEARCHES } from "./contract";
export function createSceneSearchTool(
  search: SceneSearch,
  videoIds: readonly number[],
  loadTranscript?: (videoId: number) => Promise<string | null>,
) {
  const execute = createSceneSearchService(videoIds);
  return defineTool(
    (input, { signal, reportProgress }) => execute(input, {
      checkCancelled: () => signal.throwIfAborted(), reportProgress, ...(loadTranscript ? { loadTranscript } : {}),
      // Omit an unset limit so the store applies its own default.
      search: (query, ids, limit) => limit === undefined ? search.search(query, ids, signal) : search.search(query, ids, signal, limit),
    }),
    {
      name: "search_scenes",
      description:
        "Search spoken subtitles of the user's video course by meaning, not images, and return the closest excerpts. " +
        "The default way to ground definitions, explanations, comparisons, examples and calculations, " +
        "including short terms and questions that do not explicitly mention the course. " +
        "For highlights, first identify the video's genre; visual highlights need viewing tools and candidate before/after evidence, not only matching subtitles. " +
        "For broad video navigation or visual topics without subtitle clues, overview_video/skim_video can retrieve evidence instead. " +
        "For course-wide content, call directly with video_ids set to null. For a specific video or lecture, " +
        "first identify it with get_course_info and include its ID in video_ids on every search. " +
        "Pass a natural-language query describing what you need; it does not have to be the " +
        "user's question verbatim. Optionally select video_ids from get_course_info; using " +
        "null searches the whole current course. Each scene includes video identity, timestamps, evidence text and, when available, relevance " +
        "(cosine similarity; higher is closer). relevance.weak_match means even the best scenes are only weakly related: do not present them as an answer " +
        "without checking, and do not conclude the topic is absent from the course from one search. " +
        "For long scenes, best_cue points to the original subtitle cue sharing the most wording with the query; it is a lexical hint, so confirm with read_video_window when the exact moment matters.",
      schema: z.object({
        query: z
          .string()
          .trim()
          .min(1)
          .max(2000)
          .describe("What to look for, in the same language as the course material."),
        video_ids: z.array(z.number().int().positive().safe()).min(1).max(50).nullable()
          .describe("IDs of videos in the current course to search; null for the whole course."),
        max_results: z.number().int().min(1).max(DEFAULT_SCENE_SEARCH_RESULTS).optional()
          .describe(`Maximum scenes to return, 1-${DEFAULT_SCENE_SEARCH_RESULTS}. Omit for the default; use fewer when a few top scenes suffice.`),
      }).strict(),
    },
  );
}


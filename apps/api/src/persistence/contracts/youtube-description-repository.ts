export type DueYoutubeDescription = { videoId: number; youtubeVideoId: string; missingSince: string | null };
export type YoutubeDescriptionChange = { videoId: number; youtubeVideoId: string } & (
  | { kind: 'refresh'; description: string }
  /** First time the video was absent: keep the text and look again later. */
  | { kind: 'mark_missing' }
  /** Absent again: remove the text and recheck after the normal interval. */
  | { kind: 'clear_missing' }
  /** A first fetch did not succeed: move the row behind the others still waiting. */
  | { kind: 'defer' }
);

/**
 * Descriptions sourced from the YouTube Data API. Rows without a fetch time are never
 * expired or refreshed. Only two paths write them: the first fetch of videos VideoQ
 * created with a system-owned Description (`pending`), and the opt-in backfill.
 */
export interface YoutubeDescriptionRepository {
  source(videoId: number, userId: string): Promise<{ youtubeVideoId: string } | null>;
  /** Replace the owner's Description at registration and record when it was fetched. */
  replace(videoId: number, userId: string, youtubeVideoId: string, description: string, fetchedAt: string): Promise<'replaced' | 'missing'>;
  /** Clear text fetched before the limit. Needs no provider access; returns the cleared count. */
  expire(fetchedBefore: string): Promise<number>;
  /** Oldest first. */
  due(fetchedBefore: string, limit: number): Promise<DueYoutubeDescription[]>;
  /** Empty, system-owned Descriptions still awaiting a first fetch, longest waiting first. */
  pending(limit: number): Promise<DueYoutubeDescription[]>;
  /**
   * Rows never fetched through the Data API that may hold typed text (never `pending`
   * ones): unconfirmed absences last, then by ID.
   */
  unfetched(limit: number): Promise<DueYoutubeDescription[]>;
  /**
   * Applies only to rows that are still due (`fetchedBefore`) or, with `null`, still
   * never fetched, so repeated or overlapping runs are harmless.
   */
  apply(changes: YoutubeDescriptionChange[], times: { now: string; fetchedBefore: string | null }): Promise<void>;
}

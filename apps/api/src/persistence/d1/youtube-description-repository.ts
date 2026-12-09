import { and, asc, eq, isNotNull, isNull, lt, ne, sql } from 'drizzle-orm';
import { createD1Connection } from '../../db/d1/connection';
import { runD1Batch } from '../../db/d1/query-builders';
import { videos } from '../../db/schema/sqlite';
import type { YoutubeDescriptionRepository } from '../contracts/youtube-description-repository';

export function createD1YoutubeDescriptionRepository(database: D1Database): YoutubeDescriptionRepository {
  const db = createD1Connection(database);
  const identity = (videoId: number, youtubeVideoId: string) =>
    and(eq(videos.id, videoId), eq(videos.sourceType, 'youtube'), eq(videos.youtubeVideoId, youtubeVideoId));
  return {
    async source(videoId, userId) {
      const [row] = await db.select({ youtubeVideoId: videos.youtubeVideoId }).from(videos)
        .where(and(eq(videos.id, videoId), eq(videos.userId, userId), eq(videos.sourceType, 'youtube')));
      return row ?? null;
    },
    async replace(videoId, userId, youtubeVideoId, description, fetchedAt) {
      const rows = await db.update(videos)
        .set({ description, youtubeDescriptionFetchedAt: fetchedAt, youtubeDescriptionMissingAt: null })
        .where(and(identity(videoId, youtubeVideoId), eq(videos.userId, userId))).returning({ id: videos.id });
      return rows.length ? 'replaced' : 'missing';
    },
    async expire(fetchedBefore) {
      const rows = await db.update(videos).set({ description: '' }).where(and(eq(videos.sourceType, 'youtube'),
        isNotNull(videos.youtubeDescriptionFetchedAt), lt(videos.youtubeDescriptionFetchedAt, fetchedBefore),
        ne(videos.description, ''))).returning({ id: videos.id });
      return rows.length;
    },
    async due(fetchedBefore, limit) {
      return db.select({ videoId: videos.id, youtubeVideoId: videos.youtubeVideoId, missingSince: videos.youtubeDescriptionMissingAt })
        .from(videos).where(and(eq(videos.sourceType, 'youtube'), isNotNull(videos.youtubeDescriptionFetchedAt),
          lt(videos.youtubeDescriptionFetchedAt, fetchedBefore)))
        .orderBy(asc(videos.youtubeDescriptionFetchedAt), asc(videos.id)).limit(limit);
    },
    async pending(limit) {
      return db.select({ videoId: videos.id, youtubeVideoId: videos.youtubeVideoId, missingSince: videos.youtubeDescriptionMissingAt })
        .from(videos).where(and(eq(videos.sourceType, 'youtube'), isNull(videos.youtubeDescriptionFetchedAt),
          isNotNull(videos.youtubeDescriptionPendingAt), eq(videos.description, ''), sql`length(${videos.youtubeVideoId}) = 11`))
        .orderBy(asc(videos.youtubeDescriptionPendingAt), asc(videos.id)).limit(limit);
    },
    async unfetched(limit) {
      return db.select({ videoId: videos.id, youtubeVideoId: videos.youtubeVideoId, missingSince: videos.youtubeDescriptionMissingAt })
        .from(videos).where(and(eq(videos.sourceType, 'youtube'), isNull(videos.youtubeDescriptionFetchedAt),
          isNull(videos.youtubeDescriptionPendingAt), sql`length(${videos.youtubeVideoId}) = 11`))
        .orderBy(sql`${videos.youtubeDescriptionMissingAt} IS NOT NULL`, asc(videos.id)).limit(limit);
    },
    async apply(changes, { now, fetchedBefore }) {
      if (!changes.length) return;
      // One D1 batch counts as a single query against the per-invocation limit.
      await runD1Batch(database, changes.map(change => {
        const stillDue = and(identity(change.videoId, change.youtubeVideoId),
          fetchedBefore === null ? isNull(videos.youtubeDescriptionFetchedAt) : lt(videos.youtubeDescriptionFetchedAt, fetchedBefore));
        if (change.kind === 'mark_missing') {
          return db.update(videos).set({ youtubeDescriptionMissingAt: now })
            .where(and(stillDue, isNull(videos.youtubeDescriptionMissingAt)));
        }
        if (change.kind === 'defer') {
          return db.update(videos).set({ youtubeDescriptionPendingAt: now })
            .where(and(stillDue, isNotNull(videos.youtubeDescriptionPendingAt)));
        }
        return db.update(videos).set(change.kind === 'refresh'
          ? { description: change.description, youtubeDescriptionFetchedAt: now, youtubeDescriptionMissingAt: null }
          : { description: '', youtubeDescriptionFetchedAt: now }).where(stillDue);
      }));
    },
  };
}

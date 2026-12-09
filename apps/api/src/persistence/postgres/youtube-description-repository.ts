import { and, asc, eq, isNotNull, isNull, lt, ne, sql } from 'drizzle-orm';
import { withDb } from '../../db/pool';
import { videos } from '../../db/schema';
import type { Bindings } from '../../types/bindings';
import type { YoutubeDescriptionRepository } from '../contracts/youtube-description-repository';

export function createPostgresYoutubeDescriptionRepository(env: Bindings): YoutubeDescriptionRepository {
  const identity = (videoId: number, youtubeVideoId: string) =>
    and(eq(videos.id, videoId), eq(videos.sourceType, 'youtube'), eq(videos.youtubeVideoId, youtubeVideoId));
  return {
    source: (videoId, userId) => withDb(env, async db => {
      const [row] = await db.select({ youtubeVideoId: videos.youtubeVideoId }).from(videos)
        .where(and(eq(videos.id, videoId), eq(videos.userId, userId), eq(videos.sourceType, 'youtube')));
      return row ?? null;
    }),
    replace: (videoId, userId, youtubeVideoId, description, fetchedAt) => withDb(env, async db => {
      const rows = await db.update(videos)
        .set({ description, youtubeDescriptionFetchedAt: fetchedAt, youtubeDescriptionMissingAt: null })
        .where(and(identity(videoId, youtubeVideoId), eq(videos.userId, userId))).returning({ id: videos.id });
      return rows.length ? 'replaced' as const : 'missing' as const;
    }),
    expire: fetchedBefore => withDb(env, async db => {
      const rows = await db.update(videos).set({ description: '' }).where(and(eq(videos.sourceType, 'youtube'),
        isNotNull(videos.youtubeDescriptionFetchedAt), lt(videos.youtubeDescriptionFetchedAt, fetchedBefore),
        ne(videos.description, ''))).returning({ id: videos.id });
      return rows.length;
    }),
    due: (fetchedBefore, limit) => withDb(env, db =>
      db.select({ videoId: videos.id, youtubeVideoId: videos.youtubeVideoId, missingSince: videos.youtubeDescriptionMissingAt })
        .from(videos).where(and(eq(videos.sourceType, 'youtube'), isNotNull(videos.youtubeDescriptionFetchedAt),
          lt(videos.youtubeDescriptionFetchedAt, fetchedBefore)))
        .orderBy(asc(videos.youtubeDescriptionFetchedAt), asc(videos.id)).limit(limit)),
    pending: limit => withDb(env, db =>
      db.select({ videoId: videos.id, youtubeVideoId: videos.youtubeVideoId, missingSince: videos.youtubeDescriptionMissingAt })
        .from(videos).where(and(eq(videos.sourceType, 'youtube'), isNull(videos.youtubeDescriptionFetchedAt),
          isNotNull(videos.youtubeDescriptionPendingAt), eq(videos.description, ''), sql`length(${videos.youtubeVideoId}) = 11`))
        .orderBy(asc(videos.youtubeDescriptionPendingAt), asc(videos.id)).limit(limit)),
    unfetched: limit => withDb(env, db =>
      db.select({ videoId: videos.id, youtubeVideoId: videos.youtubeVideoId, missingSince: videos.youtubeDescriptionMissingAt })
        .from(videos).where(and(eq(videos.sourceType, 'youtube'), isNull(videos.youtubeDescriptionFetchedAt),
          isNull(videos.youtubeDescriptionPendingAt), sql`length(${videos.youtubeVideoId}) = 11`))
        .orderBy(sql`${videos.youtubeDescriptionMissingAt} IS NOT NULL`, asc(videos.id)).limit(limit)),
    apply: (changes, { now, fetchedBefore }) => withDb(env, async db => {
      for (const change of changes) {
        const stillDue = and(identity(change.videoId, change.youtubeVideoId),
          fetchedBefore === null ? isNull(videos.youtubeDescriptionFetchedAt) : lt(videos.youtubeDescriptionFetchedAt, fetchedBefore));
        if (change.kind === 'mark_missing') {
          await db.update(videos).set({ youtubeDescriptionMissingAt: now })
            .where(and(stillDue, isNull(videos.youtubeDescriptionMissingAt)));
        } else if (change.kind === 'defer') {
          await db.update(videos).set({ youtubeDescriptionPendingAt: now })
            .where(and(stillDue, isNotNull(videos.youtubeDescriptionPendingAt)));
        } else {
          await db.update(videos).set(change.kind === 'refresh'
            ? { description: change.description, youtubeDescriptionFetchedAt: now, youtubeDescriptionMissingAt: null }
            : { description: '', youtubeDescriptionFetchedAt: now }).where(stillDue);
        }
      }
    }),
  };
}

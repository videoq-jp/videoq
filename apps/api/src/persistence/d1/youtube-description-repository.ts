import { and, eq, sql } from 'drizzle-orm';
import { createD1Connection } from '../../db/d1/connection';
import { users, videos } from '../../db/schema/sqlite';
import { descriptionAppendix, MAX_DESCRIPTION_CHARACTERS } from '../../domain/media/youtube-description';
import type { YoutubeDescriptionRepository } from '../contracts/youtube-description-repository';

export function createD1YoutubeDescriptionRepository(database: D1Database): YoutubeDescriptionRepository {
  const db = createD1Connection(database);
  return {
    async source(videoId, userId) {
      const [row] = await db.select({ youtubeVideoId: videos.youtubeVideoId, encryptedKey: users.searchapiApiKeyEncrypted })
        .from(videos).innerJoin(users, eq(videos.userId, users.id))
        .where(and(eq(videos.id, videoId), eq(videos.userId, userId), eq(videos.sourceType, 'youtube')));
      return row ?? null;
    },
    async append(videoId, userId, youtubeVideoId, text) {
      const appendix = descriptionAppendix(youtubeVideoId, text);
      if (!text) return 'unchanged';
      const scope = and(eq(videos.id, videoId), eq(videos.userId, userId), eq(videos.sourceType, 'youtube'), eq(videos.youtubeVideoId, youtubeVideoId));
      const next = sql<string>`CASE WHEN ${videos.description}='' THEN ${text} ELSE ${videos.description} || ${appendix} END`;
      const rows = await db.update(videos).set({ description: next }).where(and(scope,
        sql`${videos.description} <> ${text} AND instr(${videos.description}, ${appendix})=0`,
        sql`length(${next}) <= ${MAX_DESCRIPTION_CHARACTERS}`)).returning({ id: videos.id });
      if (rows.length) return 'appended';
      const [current] = await db.select({ description: videos.description }).from(videos).where(scope);
      if (!current) return 'missing';
      if (current.description === text || current.description.includes(appendix)) return 'unchanged';
      return 'too_long';
    },
  };
}

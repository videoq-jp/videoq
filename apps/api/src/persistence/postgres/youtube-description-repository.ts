import { and, eq, sql } from 'drizzle-orm';
import { withDb } from '../../db/pool';
import { users, videos } from '../../db/schema';
import { descriptionAppendix, MAX_DESCRIPTION_CHARACTERS } from '../../domain/media/youtube-description';
import type { Bindings } from '../../types/bindings';
import type { YoutubeDescriptionRepository } from '../contracts/youtube-description-repository';

export function createPostgresYoutubeDescriptionRepository(env: Bindings): YoutubeDescriptionRepository {
  return {
    source: (videoId, userId) => withDb(env, async db => {
      const [row] = await db.select({ youtubeVideoId: videos.youtubeVideoId, encryptedKey: users.searchapiApiKeyEncrypted })
        .from(videos).innerJoin(users, eq(videos.userId, users.id))
        .where(and(eq(videos.id, videoId), eq(videos.userId, userId), eq(videos.sourceType, 'youtube')));
      return row ?? null;
    }),
    append: (videoId, userId, youtubeVideoId, text) => withDb(env, async db => {
      const appendix = descriptionAppendix(youtubeVideoId, text);
      if (!text) return 'unchanged' as const;
      const scope = and(eq(videos.id, videoId), eq(videos.userId, userId), eq(videos.sourceType, 'youtube'), eq(videos.youtubeVideoId, youtubeVideoId));
      const next = sql<string>`CASE WHEN ${videos.description}='' THEN ${text} ELSE ${videos.description} || ${appendix} END`;
      const rows = await db.update(videos).set({ description: next }).where(and(scope,
        sql`${videos.description} <> ${text} AND strpos(${videos.description}, ${appendix})=0`,
        sql`char_length(${next}) <= ${MAX_DESCRIPTION_CHARACTERS}`)).returning({ id: videos.id });
      if (rows.length) return 'appended' as const;
      const [current] = await db.select({ description: videos.description }).from(videos).where(scope);
      if (!current) return 'missing' as const;
      if (current.description === text || current.description.includes(appendix)) return 'unchanged' as const;
      return 'too_long' as const;
    }),
  };
}

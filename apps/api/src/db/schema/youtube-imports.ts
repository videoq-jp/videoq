import { sql } from 'drizzle-orm';
import { pgTable, bigint, integer, text, timestamp, index, check, foreignKey } from 'drizzle-orm/pg-core';
import { users } from './modern';

/**
 * Append-only ledger of YouTube caption imports that consumed an allowance (#2174).
 * Deleting the video keeps the row, so deleting and re-importing does not restore allowance.
 */
export const youtubeImportEvents = pgTable('youtube_import_events', {
  id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
  userId: text('user_id').notNull(),
  youtubeVideoId: text('youtube_video_id').notNull(),
  allowance: text('allowance').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
}, table => [
  index('youtube_import_events_user_created_idx').on(table.userId, table.allowance, table.createdAt),
  index('youtube_import_events_created_idx').on(table.createdAt),
  foreignKey({ columns: [table.userId], foreignColumns: [users.id], name: 'youtube_import_events_user_id_fkey' }).onDelete('cascade'),
  check('youtube_import_events_allowance_check', sql`${table.allowance} IN ('plan', 'public')`),
]);

/** Captions fetched with VideoQ's TranscriptAPI key, shared across users by YouTube video ID. */
export const youtubeTranscriptCache = pgTable('youtube_transcript_cache', {
  youtubeVideoId: text('youtube_video_id').primaryKey(),
  transcript: text('transcript').notNull(),
  durationSeconds: integer('duration_seconds').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
}, table => [
  check('youtube_transcript_cache_duration_check', sql`${table.durationSeconds} >= 0`),
]);

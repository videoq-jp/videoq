import { sql } from 'drizzle-orm';
import { sqliteTable, integer, text, check } from 'drizzle-orm/sqlite-core';
import { videos } from './modern';

export const videoYoutubeRecovery = sqliteTable('video_youtube_recovery', {
  videoId: integer('video_id').primaryKey().references(() => videos.id, { onDelete: 'cascade' }),
  generation: text('generation').notNull().default(''),
  manualAttemptTimes: text('manual_attempt_times', { mode: 'json' }).$type<number[]>().notNull().default(sql`'[]'`),
  manualAttempts: integer('manual_attempts').notNull().default(0),
  manualWindowStartedAt: integer('manual_window_started_at').notNull().default(0),
  lastManualAttemptAt: integer('last_manual_attempt_at'),
  automaticAttempts: integer('automatic_attempts').notNull().default(0),
  automaticRetryPending: integer('automatic_retry_pending', { mode: 'boolean' }).notNull().default(false),
}, table => [
  check('video_youtube_recovery_manual_attempts_check', sql`${table.manualAttempts} >= 0`),
  check('video_youtube_recovery_automatic_attempts_check', sql`${table.automaticAttempts} >= 0`),
]);

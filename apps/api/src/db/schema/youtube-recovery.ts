import { sql } from 'drizzle-orm';
import { pgTable, bigint, integer, text, boolean, jsonb, check } from 'drizzle-orm/pg-core';
import { videos } from './modern';

/** Manual generations fence old deliveries; counters survive queue redelivery. */
export const videoYoutubeRecovery = pgTable('video_youtube_recovery', {
  videoId: bigint('video_id', { mode: 'number' }).primaryKey().references(() => videos.id, { onDelete: 'cascade' }),
  generation: text('generation').notNull().default(''),
  manualAttemptTimes: jsonb('manual_attempt_times').$type<number[]>().notNull().default([]),
  manualAttempts: integer('manual_attempts').notNull().default(0),
  manualWindowStartedAt: bigint('manual_window_started_at', { mode: 'number' }).notNull().default(0),
  lastManualAttemptAt: bigint('last_manual_attempt_at', { mode: 'number' }),
  automaticAttempts: integer('automatic_attempts').notNull().default(0),
  automaticRetryPending: boolean('automatic_retry_pending').notNull().default(false),
}, table => [
  check('video_youtube_recovery_manual_attempts_check', sql`${table.manualAttempts} >= 0`),
  check('video_youtube_recovery_automatic_attempts_check', sql`${table.automaticAttempts} >= 0`),
]);

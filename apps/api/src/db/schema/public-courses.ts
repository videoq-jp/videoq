import { sql } from 'drizzle-orm';
import { pgTable, bigint, integer, text, boolean, timestamp, index, uniqueIndex, check, foreignKey, primaryKey } from 'drizzle-orm/pg-core';
import { users, videoCourses } from './modern';

/** A row makes a course public at `/c/{slug}` (#2175); share links stay in `video_courses.share_slug`. */
export const publicCourses = pgTable('public_courses', {
  courseId: bigint('course_id', { mode: 'number' }).primaryKey(),
  slug: text('slug').notNull(),
  status: text('status').notNull(),
  tier: text('tier').notNull().default('third_party'),
  indexable: boolean('indexable').notNull().default(false),
  publishedAt: timestamp('published_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  statusReason: text('status_reason').notNull().default(''),
  statusChangedAt: timestamp('status_changed_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  dailyAnswerCap: integer('daily_answer_cap'),
}, table => [
  uniqueIndex('public_courses_slug_ci_uniq').using('btree', sql`lower(${table.slug})`),
  index('public_courses_status_idx').on(table.status),
  foreignKey({ columns: [table.courseId], foreignColumns: [videoCourses.id], name: 'public_courses_course_id_fkey' }).onDelete('cascade'),
  check('public_courses_status_check', sql`${table.status} IN ('published', 'owner_unpublished', 'suspended')`),
  check('public_courses_tier_check', sql`${table.tier} IN ('owner_verified', 'third_party')`),
  check('public_courses_daily_answer_cap_check', sql`${table.dailyAnswerCap} IS NULL OR ${table.dailyAnswerCap} >= 0`),
]);

/** Accounts allowed to publish during the allowlist stage (#2181). */
export const publicPublishers = pgTable('public_publishers', {
  userId: text('user_id').primaryKey(),
  grantedAt: timestamp('granted_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
}, table => [
  foreignKey({ columns: [table.userId], foreignColumns: [users.id], name: 'public_publishers_user_id_fkey' }).onDelete('cascade'),
]);

/** YouTube channels whose videos must not appear in public courses (#2179). */
export const channelOptOuts = pgTable('channel_opt_outs', {
  channelId: text('channel_id').primaryKey(),
  requestedAt: timestamp('requested_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  /** Only verified opt-outs take effect: an unverified request could come from anyone (#2179). */
  verified: boolean('verified').notNull().default(false),
  contactEmail: text('contact_email').notNull().default(''),
  note: text('note').notNull().default(''),
  verifiedAt: timestamp('verified_at', { withTimezone: true, mode: 'string' }),
});

/**
 * Notices about public courses (#2179), including rights holders' requests under the
 * Act on Countermeasures against Infringement of Rights through Specified Telecommunications
 * art. 3(2)(ii): the sender is asked, and removal follows if no objection arrives in seven days.
 */
export const publicCourseReports = pgTable('public_course_reports', {
  id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
  courseId: bigint('course_id', { mode: 'number' }),
  slug: text('slug').notNull(),
  kind: text('kind').notNull(),
  details: text('details').notNull(),
  reporterEmail: text('reporter_email').notNull(),
  rightsHolder: boolean('rights_holder').notNull().default(false),
  status: text('status').notNull().default('open'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  inquirySentAt: timestamp('inquiry_sent_at', { withTimezone: true, mode: 'string' }),
  resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'string' }),
  resolutionNote: text('resolution_note').notNull().default(''),
}, table => [
  index('public_course_reports_status_idx').on(table.status, table.createdAt),
  foreignKey({ columns: [table.courseId], foreignColumns: [videoCourses.id], name: 'public_course_reports_course_id_fkey' }).onDelete('set null'),
  check('public_course_reports_kind_check', sql`${table.kind} IN ('copyright', 'privacy', 'other')`),
  check('public_course_reports_status_check', sql`${table.status} IN ('open', 'inquiry_sent', 'removed', 'kept', 'rejected')`),
]);

/** YouTube channels an account proved it owns through Google OAuth (#2176); no token is stored. */
export const youtubeChannelVerifications = pgTable('youtube_channel_verifications', {
  userId: text('user_id').notNull(),
  channelId: text('channel_id').notNull(),
  verifiedAt: timestamp('verified_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
}, table => [
  primaryKey({ columns: [table.userId, table.channelId], name: 'youtube_channel_verifications_pkey' }),
  index('youtube_channel_verifications_channel_idx').on(table.channelId),
  foreignKey({ columns: [table.userId], foreignColumns: [users.id], name: 'youtube_channel_verifications_user_id_fkey' }).onDelete('cascade'),
]);

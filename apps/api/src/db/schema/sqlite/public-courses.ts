import { sql } from 'drizzle-orm';
import { sqliteTable, integer, text, index, uniqueIndex, check, foreignKey, primaryKey } from 'drizzle-orm/sqlite-core';
import { users, videoCourses } from './modern';

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

/** A row makes a course public at `/c/{slug}` (#2175); share links stay in `video_courses.share_slug`. */
export const publicCourses = sqliteTable('public_courses', {
  courseId: integer('course_id').primaryKey(),
  slug: text('slug').notNull(),
  status: text('status').notNull(),
  tier: text('tier').notNull().default('third_party'),
  indexable: integer('indexable', { mode: 'boolean' }).notNull().default(false),
  publishedAt: text('published_at').notNull().default(now),
  statusReason: text('status_reason').notNull().default(''),
  statusChangedAt: text('status_changed_at').notNull().default(now),
  dailyAnswerCap: integer('daily_answer_cap'),
}, table => [
  uniqueIndex('public_courses_slug_ci_uniq').on(sql`lower(${table.slug})`),
  index('public_courses_status_idx').on(table.status),
  foreignKey({ columns: [table.courseId], foreignColumns: [videoCourses.id], name: 'public_courses_course_id_fkey' }).onDelete('cascade'),
  check('public_courses_status_check', sql`${table.status} IN ('published', 'owner_unpublished', 'suspended')`),
  check('public_courses_tier_check', sql`${table.tier} IN ('owner_verified', 'third_party')`),
  check('public_courses_daily_answer_cap_check', sql`${table.dailyAnswerCap} IS NULL OR ${table.dailyAnswerCap} >= 0`),
]);

/** Accounts allowed to publish during the allowlist stage (#2181). */
export const publicPublishers = sqliteTable('public_publishers', {
  userId: text('user_id').primaryKey(),
  grantedAt: text('granted_at').notNull().default(now),
}, table => [
  foreignKey({ columns: [table.userId], foreignColumns: [users.id], name: 'public_publishers_user_id_fkey' }).onDelete('cascade'),
]);

/** YouTube channels whose videos must not appear in public courses (#2179). */
export const channelOptOuts = sqliteTable('channel_opt_outs', {
  channelId: text('channel_id').primaryKey(),
  requestedAt: text('requested_at').notNull().default(now),
  /** Only verified opt-outs take effect: an unverified request could come from anyone (#2179). */
  verified: integer('verified', { mode: 'boolean' }).notNull().default(false),
  contactEmail: text('contact_email').notNull().default(''),
  note: text('note').notNull().default(''),
  verifiedAt: text('verified_at'),
});

/** Notices about public courses (#2179); see the PostgreSQL schema for the procedure. */
export const publicCourseReports = sqliteTable('public_course_reports', {
  id: integer().primaryKey({ autoIncrement: true }),
  courseId: integer('course_id'),
  slug: text('slug').notNull(),
  kind: text('kind').notNull(),
  details: text('details').notNull(),
  reporterEmail: text('reporter_email').notNull(),
  rightsHolder: integer('rights_holder', { mode: 'boolean' }).notNull().default(false),
  status: text('status').notNull().default('open'),
  createdAt: text('created_at').notNull().default(now),
  inquirySentAt: text('inquiry_sent_at'),
  resolvedAt: text('resolved_at'),
  resolutionNote: text('resolution_note').notNull().default(''),
}, table => [
  index('public_course_reports_status_idx').on(table.status, table.createdAt),
  foreignKey({ columns: [table.courseId], foreignColumns: [videoCourses.id], name: 'public_course_reports_course_id_fkey' }).onDelete('set null'),
  check('public_course_reports_kind_check', sql`${table.kind} IN ('copyright', 'privacy', 'other')`),
  check('public_course_reports_status_check', sql`${table.status} IN ('open', 'inquiry_sent', 'removed', 'kept', 'rejected')`),
]);

/** YouTube channels an account proved it owns through Google OAuth (#2176); no token is stored. */
export const youtubeChannelVerifications = sqliteTable('youtube_channel_verifications', {
  userId: text('user_id').notNull(),
  channelId: text('channel_id').notNull(),
  verifiedAt: text('verified_at').notNull().default(now),
}, table => [
  primaryKey({ columns: [table.userId, table.channelId], name: 'youtube_channel_verifications_pkey' }),
  index('youtube_channel_verifications_channel_idx').on(table.channelId),
  foreignKey({ columns: [table.userId], foreignColumns: [users.id], name: 'youtube_channel_verifications_user_id_fkey' }).onDelete('cascade'),
]);

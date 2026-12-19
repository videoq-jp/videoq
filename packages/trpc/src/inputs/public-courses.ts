import { z } from "zod";
import { textValueSchema } from "../text-value";

const courseId = z.number().int().positive();

export const publicCoursesInputSchemas = {
  "publicCourses.status": z.object({ courseId }).strict(),
  "publicCourses.publish": z.object({ courseId, slug: z.string().min(1).max(64) }).strict(),
  "publicCourses.unpublish": z.object({ courseId }).strict(),
  "publicCourses.report": z.object({
    slug: z.string().min(1).max(64),
    kind: z.enum(["copyright", "privacy", "other"]),
    details: textValueSchema.trim().min(10).max(4000),
    reporterEmail: z.email().max(254),
    rightsHolder: z.boolean(),
  }).strict(),
  "publicCourses.requestChannelOptOut": z.object({
    channel: z.string().trim().min(1).max(200),
    contactEmail: z.email().max(254),
    note: textValueSchema.max(2000).default(""),
  }).strict(),
  "admin.publicCourseReports": z.object({ status: z.enum(["unresolved", "all"]).default("unresolved") }).strict(),
  "admin.actOnPublicCourseReport": z.object({
    id: z.number().int().positive(),
    action: z.enum(["suspend", "inquiry_sent", "remove", "keep", "reject"]),
    note: textValueSchema.max(2000).default(""),
  }).strict(),
  "admin.channelOptOuts": z.undefined(),
  "admin.verifyChannelOptOut": z.object({ channelId: z.string().regex(/^UC[A-Za-z0-9_-]{22}$/), verified: z.boolean() }).strict(),
  "account.youtubeChannels": z.undefined(),
  "account.removeYoutubeChannel": z.object({ channelId: z.string().regex(/^UC[A-Za-z0-9_-]{22}$/) }).strict(),
  "account.optOutYoutubeChannel": z.object({ channelId: z.string().regex(/^UC[A-Za-z0-9_-]{22}$/) }).strict(),
  "admin.publicCourseMetrics": z.object({ days: z.number().int().min(1).max(90).default(30) }).strict(),
  "admin.setPublicPublisher": z.object({ id: textValueSchema.min(1), allowed: z.boolean() }).strict(),
  "admin.publicPublisherStatus": z.object({ id: textValueSchema.min(1) }).strict(),
};

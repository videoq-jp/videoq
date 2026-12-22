import { z } from "zod";

const failureCode = z.enum([
  "PUBLISHER_NOT_ALLOWED", "LMS_MANAGED", "DESCRIPTION_REQUIRED", "NO_VIDEOS", "NOT_YOUTUBE", "NOT_READY",
  "METADATA_UNCHECKED", "NOT_PUBLIC_ON_YOUTUBE", "NOT_EMBEDDABLE", "CHANNEL_OPTED_OUT", "MADE_FOR_KIDS", "OWNER_LIMIT",
]);
export const publicCourseFailureSchema = z.object({ code: failureCode, video_ids: z.array(z.number().int()).optional() });

export const publicCourseStateSchema = z.object({
  stage: z.enum(["allowlist", "open"]),
  public: z.object({
    slug: z.string(),
    status: z.enum(["published", "owner_unpublished", "suspended"]),
    tier: z.enum(["owner_verified", "third_party"]),
    indexable: z.boolean(),
    published_at: z.string(),
    status_reason: z.string(),
  }).nullable(),
  failures: z.array(publicCourseFailureSchema),
});

export const publicCourseReportSchema = z.object({
  id: z.number(), course_id: z.number().nullable(), slug: z.string(), course_status: z.string().nullable(),
  kind: z.enum(["copyright", "privacy", "other"]), details: z.string(), reporter_email: z.string(), rights_holder: z.boolean(),
  status: z.enum(["open", "inquiry_sent", "removed", "kept", "rejected"]), created_at: z.string(),
  inquiry_sent_at: z.string().nullable(), inquiry_deadline: z.string().nullable(), resolved_at: z.string().nullable(), resolution_note: z.string(),
});
export const channelOptOutSchema = z.object({
  channel_id: z.string(), requested_at: z.string(), verified: z.boolean(), verified_at: z.string().nullable(), contact_email: z.string(), note: z.string(),
});

const count = z.number().int().nonnegative();
export const publicCourseMetricsSchema = z.object({
  stage: z.enum(["off", "allowlist", "open"]),
  indexing: z.boolean(),
  since: z.string(),
  courses: z.object({ published: count, owner_unpublished: count, suspended: count, owner_verified: count, third_party: count, indexable: count }),
  publishers: count,
  answers: z.object({ started: count, completed: count }),
  imports: z.object({ plan: count, public: count }),
  reports: z.object({ unresolved: count, received: count }),
  opt_outs: z.object({ verified: count, pending: count }),
});

export const publicCoursesOutputSchemas = {
  "admin.publicCourseMetrics": publicCourseMetricsSchema,
  "account.youtubeChannels": z.object({
    available: z.boolean(),
    channels: z.array(z.object({ channel_id: z.string(), verified_at: z.string(), expires_at: z.string(), opted_out: z.boolean() })),
  }),
  "account.removeYoutubeChannel": z.object({ success: z.literal(true) }),
  "account.optOutYoutubeChannel": z.object({ unpublished: z.number().int().nonnegative() }),
  "publicCourses.report": z.object({ success: z.literal(true) }),
  "publicCourses.requestChannelOptOut": z.object({ success: z.literal(true) }),
  "admin.publicCourseReports": z.array(publicCourseReportSchema),
  "admin.actOnPublicCourseReport": publicCourseReportSchema,
  "admin.channelOptOuts": z.array(channelOptOutSchema),
  "admin.verifyChannelOptOut": z.object({ unpublished: z.number().int().nonnegative() }),
  "publicCourses.status": publicCourseStateSchema,
  "publicCourses.publish": publicCourseStateSchema,
  "publicCourses.unpublish": z.object({ success: z.literal(true) }),
  "admin.setPublicPublisher": z.object({ allowed: z.boolean() }),
  "admin.publicPublisherStatus": z.object({ allowed: z.boolean() }),
};

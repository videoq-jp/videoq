import { z } from "zod";

const failureCode = z.enum([
  "PUBLISHER_NOT_ALLOWED", "LMS_MANAGED", "DESCRIPTION_REQUIRED", "NO_VIDEOS", "NOT_YOUTUBE", "NOT_READY",
  "METADATA_UNCHECKED", "NOT_PUBLIC_ON_YOUTUBE", "NOT_EMBEDDABLE", "CHANNEL_OPTED_OUT",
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

export const publicCoursesOutputSchemas = {
  "publicCourses.status": publicCourseStateSchema,
  "publicCourses.publish": publicCourseStateSchema,
  "publicCourses.unpublish": z.object({ success: z.literal(true) }),
  "admin.setPublicPublisher": z.object({ allowed: z.boolean() }),
  "admin.publicPublisherStatus": z.object({ allowed: z.boolean() }),
};

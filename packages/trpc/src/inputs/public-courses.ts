import { z } from "zod";
import { textValueSchema } from "../text-value";

const courseId = z.number().int().positive();

export const publicCoursesInputSchemas = {
  "publicCourses.status": z.object({ courseId }).strict(),
  "publicCourses.publish": z.object({ courseId, slug: z.string().min(1).max(64) }).strict(),
  "publicCourses.unpublish": z.object({ courseId }).strict(),
  "admin.setPublicPublisher": z.object({ id: textValueSchema.min(1), allowed: z.boolean() }).strict(),
  "admin.publicPublisherStatus": z.object({ id: textValueSchema.min(1) }).strict(),
};

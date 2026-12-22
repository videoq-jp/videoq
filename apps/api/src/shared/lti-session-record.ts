import { z } from 'zod';

export const sessionRecord = z.object({
  transport: z.enum(["native", "classroom"]).optional(),
  moodleAuthor: z.object({ user_id: z.string(), username: z.string().max(255), email: z.string().max(320) }).optional(),
  registrationId: z.string(), registrationHash: z.string(), deploymentId: z.string(), contextId: z.string(), resourceLinkId: z.string(),
  locale: z.enum(["ja", "en"]).default("en"),
  scopeVideoIds: z.array(z.number().int().positive()).optional(),
  serviceSubject: z.string().min(1).max(255).optional(),
  accessProof: z.object({ token: z.string().max(2200), subject: z.string() }).optional(),
  courseId: z.number().int().positive(), videoId: z.number().int().positive().safe().optional(), resourceGeneration: z.number().int().positive().safe().optional(), subjectHash: z.string(), roles: z.array(z.string()),
});

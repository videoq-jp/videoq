import { z } from 'zod';

export const identifier = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const launchSchema = z.object({
  courseId: identifier, itemId: identifier,
  itemType: z.enum(['courseWork', 'announcements', 'courseWorkMaterials']),
  attachmentId: identifier.optional(), addOnToken: z.string().min(1).max(4096).optional(),
  login_hint: z.string().min(1).max(255).optional(),
  view: z.enum(['discovery', 'teacher', 'student']),
}).strict().refine(value => value.view === 'discovery' ? !!value.addOnToken && !value.attachmentId : !!value.attachmentId);
export type ClassroomLaunch = z.infer<typeof launchSchema>;

import { z } from 'zod';
import type { Bindings } from '../../types/bindings';
import { hasSecretEncryptionKey } from '../../lib/secret-encryption';
import { identifier } from '../../shared/classroom-launch';

export const materialSchema = z.object({
  id: identifier, title: z.string().min(1).max(500),
  videoIds: z.array(z.number().int().positive().safe()).min(1).max(1000),
}).strict();
const schema = z.object({
  toolOrigin: z.url().refine(value => new URL(value).protocol === 'https:' && new URL(value).origin === value),
}).strict();
export type ClassroomConfig = z.infer<typeof schema>;
export type ClassroomCourse = { classroomCourseId: string; videoqCourseId: number; materials: z.infer<typeof materialSchema>[] };
export type ClassroomMaterial = z.infer<typeof materialSchema>;
export function classroomConfig(env: Bindings): ClassroomConfig | null {
  if (!env.CLASSROOM_CONFIG?.trim() || env.CLASSROOM_CONFIG.trim() === 'false') return null;
  if (!env.CLASSROOM_CLIENT_ID || !env.CLASSROOM_CLIENT_SECRET || !hasSecretEncryptionKey(env))
    throw new Error('Classroom OAuth credentials and secret encryption key are required');
  const parsed = schema.safeParse(JSON.parse(env.CLASSROOM_CONFIG));
  if (!parsed.success) throw new Error('Invalid CLASSROOM_CONFIG');
  return parsed.data;
}
export { classroomFeatures } from './workflow-service';

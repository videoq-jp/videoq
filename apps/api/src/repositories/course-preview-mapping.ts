import { coursePreviewVideoSchema } from '@videoq/trpc/schema';
import type { Bindings } from '../types/bindings';
import type { CourseListItem } from '../persistence/contracts/course-repository';
import { resolveFileUrl } from '../integrations/media';

/** SQL JSON carries only the first linked video's preview fields, never a transcript. */
export async function mapCoursePreview(env: Bindings, value: unknown): Promise<NonNullable<CourseListItem['preview_video']> | null> {
  if (value == null) return null;
  const decoded: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  const preview = coursePreviewVideoSchema.parse(decoded);
  return { ...preview, file: await resolveFileUrl(env, preview.file) };
}

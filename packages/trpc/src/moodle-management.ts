import { z } from 'zod';

/** Public LTI registration identifiers select context; they grant no authority. */
export const moodleManagementRequest = z.object({
  issuer: z.string().min(1).max(2048).refine(value => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && !/[\s\\]/.test(value);
    } catch { return false; }
  }).transform(value => value.replace(/\/+$/, '')),
  clientId: z.string().min(1).max(255),
  deploymentId: z.string().regex(/^[1-9][0-9]{0,17}$/),
}).strict();

export const moodleManagementContext = z.object({
  connection: z.object({ owned: z.boolean(), active: z.boolean().nullable() }).strict(),
  permissions: z.object({ account: z.boolean(), billing: z.boolean(), systemAdmin: z.boolean() }).strict(),
}).strict();

const teachingProvider = z.enum(['moodle', 'classroom']);

/** `POST /teaching/review`: the class waiting to be connected and the user's own courses. */
export const teachingReview = z.object({
  provider: teachingProvider,
  title: z.string(),
  teacherName: z.string(),
  contextId: z.string(),
  courses: z.array(z.object({ id: z.number().int(), name: z.string() })),
});

/** `GET /teaching/connections`. */
export const teachingConnections = z.object({
  connections: z.array(z.object({
    id: z.string(),
    // Stored as free text; an unknown provider must not hide the whole list.
    provider: z.string(),
    name: z.string(),
    contextId: z.string(),
    active: z.boolean(),
  })),
});

/** `POST /lms/pairing`: a one-time pairing code for the Moodle plugin. */
export const lmsPairing = z.object({ code: z.string() });

export function parseMoodleManagementSearch(search: string) {
  if (search.length > 8192) return null;
  const params = new URLSearchParams(search);
  if (params.size !== 3 || ['issuer', 'clientId', 'deploymentId'].some(name => params.getAll(name).length !== 1)) return null;
  const result = moodleManagementRequest.safeParse(Object.fromEntries(params));
  return result.success ? result.data : null;
}

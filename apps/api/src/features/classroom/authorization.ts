import { launchSchema } from '../../shared/classroom-launch';
import { sessionRecord } from '../../shared/lti-session-record';
import { sha256Hex } from '../../shared/crypto';
import { z } from 'zod';
import type { Bindings } from '../../types/bindings';
import { type ClassroomConfig } from './config';
export { classroomAccess, authorizeAttachment } from '../../integrations/classroom-authorization';
export { materialUri, attachmentMaterial } from './authorization-service';

export const classroomSession = sessionRecord.extend({ transport: z.literal('classroom'),
  classroom: z.object({ accountEnvelope: z.string(), launch: launchSchema, materialId: z.string() }),
});
export async function configFingerprint(env: Bindings, config: ClassroomConfig) {
  return sha256Hex(JSON.stringify([config, env.CLASSROOM_CLIENT_ID]));
}

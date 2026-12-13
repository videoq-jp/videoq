import { sha256Hex } from '../../shared/crypto';
import { registrationFingerprintInput } from '../../domain/lms/learning-features';
import type { LtiRegistration } from '../../domain/lms/lti-registration';
export type { LearningAuthorization } from '../../application/lti-authorization';
export { learningFeatures } from '../../domain/lms/learning-features';

export function registrationFingerprint(reg: LtiRegistration) {
  return sha256Hex(registrationFingerprintInput(reg));
}

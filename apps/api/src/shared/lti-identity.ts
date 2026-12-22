import { sha256Hex } from './crypto';
import { asApiError } from './errors';
import { checkLtiDataSubject, ltiSubjectKeyInput } from '../application/subject-identity';
import type { LtiDataSubject } from '../application/subject-identity';
export type { LtiDataSubject } from '../application/subject-identity';

export const ltiSubjectKey = (scope: { registrationId: string; subjectHash: string }) => sha256Hex(ltiSubjectKeyInput(scope));
export function checkedLtiSubject(subject: LtiDataSubject): LtiDataSubject {
  try { return checkLtiDataSubject(subject); }
  catch (error) { throw asApiError(error) ?? error; }
}

import { textValueFailure } from '@videoq/domain/text-value';
import { validationFailure } from './errors';

/** Keep legacy and Unicode IDs intact while rejecting text that cannot persist. */
export function assertUserIdText(...ids: string[]): void {
  for (const id of ids) {
    const failure = textValueFailure(id);
    if (failure) throw validationFailure(failure);
  }
}

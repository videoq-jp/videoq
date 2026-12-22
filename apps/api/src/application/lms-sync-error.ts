import { ApplicationError } from './errors';

export class LmsSyncError extends Error {
  constructor(public readonly status: 400 | 401 | 403 | 404 | 409 | 413, public readonly code: string) {
    super(code);
  }
}

/** Preserve the connector transport's existing error class and flat error envelope. */
export function asLmsSyncError(error: unknown): LmsSyncError | null {
  if (error instanceof LmsSyncError) return error;
  if (error instanceof ApplicationError) {
    if (error.kind === 'conflict') return new LmsSyncError(409, error.code);
    if (error.kind === 'forbidden') return new LmsSyncError(403, error.code);
    if (error.kind === 'validation') return new LmsSyncError(400, error.code);
  }
  return null;
}

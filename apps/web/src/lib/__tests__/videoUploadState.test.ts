import { describe, expect, it } from 'vitest';
import {
  compressionError,
  initialUploadState,
  uploadErrorMessage,
  uploadReducer,
  type UploadAction,
  type UploadState,
} from '@/lib/videoUploadState';

const run = (actions: UploadAction[], from: UploadState = initialUploadState) => actions.reduce(uploadReducer, from);
const sizes = { before: 100, after: 40 };

describe('uploadReducer', () => {
  it('moves editing -> compressing -> uploading -> accepted for a file', () => {
    let state = run([{ type: 'compressionStarted' }, { type: 'progress', percent: 55 }]);
    expect(state).toEqual({ phase: 'compressing', progress: 55 });
    state = run([{ type: 'compressionFinished', sizes }, { type: 'uploadStarted' }, { type: 'progress', percent: 30 }], state);
    expect(state).toEqual({ phase: 'uploading', progress: 30, compressedSizes: sizes });
    state = uploadReducer(state, { type: 'accepted', warning: 'videos.upload.warning.tagsFailed' });
    expect(state).toEqual({ phase: 'accepted', warning: 'videos.upload.warning.tagsFailed', compressedSizes: sizes });
  });

  it('starts a YouTube upload straight from editing without compression sizes', () => {
    const editing: UploadState = { phase: 'editing', error: { kind: 'validation', failure: 'no_title' }, compressedSizes: sizes };
    expect(uploadReducer(editing, { type: 'uploadStarted' })).toEqual({ phase: 'uploading', progress: 0, compressedSizes: null });
  });

  it('returns to editing with a typed error and keeps the last compression result', () => {
    const uploading: UploadState = { phase: 'uploading', progress: 80, compressedSizes: sizes };
    const error = { kind: 'quota', limit: 'monthly' } as const;
    expect(uploadReducer(uploading, { type: 'failed', error })).toEqual({ phase: 'editing', error, compressedSizes: sizes });
  });

  it('a failed compression leaves no sizes', () => {
    const state = run([{ type: 'compressionStarted' }, { type: 'failed', error: { kind: 'compression', failure: 'canceled' } }]);
    expect(state).toEqual({ phase: 'editing', error: { kind: 'compression', failure: 'canceled' }, compressedSizes: null });
  });

  it('ignores progress and edits outside the in-flight phases where they do not apply', () => {
    expect(uploadReducer(initialUploadState, { type: 'progress', percent: 10 })).toBe(initialUploadState);
    const compressing: UploadState = { phase: 'compressing', progress: 5 };
    expect(uploadReducer(compressing, { type: 'edit' })).toBe(compressing);
    const accepted: UploadState = { phase: 'accepted', warning: null, compressedSizes: sizes };
    expect(uploadReducer(accepted, { type: 'edit' })).toEqual(initialUploadState);
    expect(uploadReducer(accepted, { type: 'compressionFinished', sizes })).toBe(accepted);
  });

  it('resets from any phase', () => {
    expect(uploadReducer({ phase: 'uploading', progress: 50, compressedSizes: sizes }, { type: 'reset' })).toEqual(initialUploadState);
  });
});

describe('uploadErrorMessage', () => {
  it('maps every typed error to one i18n key with params', () => {
    expect(uploadErrorMessage({ kind: 'validation', failure: 'file_too_large', maxSizeMb: 500 }))
      .toEqual({ key: 'videos.upload.validation.fileTooLarge', params: { max_size_mb: 500 } });
    expect(uploadErrorMessage({ kind: 'validation', failure: 'no_file' })).toEqual({ key: 'videos.upload.validation.noFile', params: {} });
    expect(uploadErrorMessage({ kind: 'quota', limit: 'storage' }).key).toBe('videos.upload.validation.storageLimitExceeded');
    expect(uploadErrorMessage({ kind: 'quota', limit: 'youtube_imports' }).key).toBe('videos.upload.validation.youtubeImportLimitExceeded');
    expect(uploadErrorMessage({ kind: 'quota', limit: 'youtube_paused' }).key).toBe('videos.upload.validation.youtubeImportPaused');
    expect(uploadErrorMessage({ kind: 'server_file_too_large', params: { max_size_mb: 1 } }))
      .toEqual({ key: 'videos.upload.validation.fileTooLarge', params: { max_size_mb: 1 } });
    expect(uploadErrorMessage({ kind: 'compression', failure: 'noSpace' }).key).toBe('videos.upload.compression.noSpace');
    expect(uploadErrorMessage({ kind: 'unexpected', message: 'Upload failed' })).toEqual({ key: 'Upload failed', params: {} });
  });
});

describe('compressionError', () => {
  it('classifies aborts, known codes, and unknown failures', () => {
    expect(compressionError(new DOMException('x', 'AbortError'))).toEqual({ kind: 'compression', failure: 'canceled' });
    expect(compressionError(new Error('videos.upload.compression.tooLarge'))).toEqual({ kind: 'compression', failure: 'tooLarge' });
    expect(compressionError(new Error('videos.upload.compression.unsupportedFile'))).toEqual({ kind: 'compression', failure: 'unsupportedFile' });
    expect(compressionError(new Error('boom'))).toEqual({ kind: 'compression', failure: 'failed' });
    expect(compressionError('nope')).toEqual({ kind: 'compression', failure: 'failed' });
  });
});

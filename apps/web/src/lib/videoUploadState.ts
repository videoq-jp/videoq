import type { UploadFailure } from '@/application/video-upload';

/** Reasons a browser-side compression can stop; each maps to one i18n key. */
export type CompressionFailure = 'unsupported' | 'unsupportedFile' | 'failed' | 'noSpace' | 'tooLarge' | 'canceled';
const compressionFailures = ['unsupported', 'unsupportedFile', 'failed', 'noSpace', 'tooLarge', 'canceled'] as const satisfies readonly CompressionFailure[];

export type UploadError =
  | { kind: 'validation'; failure: UploadFailure; maxSizeMb?: number }
  | { kind: 'quota'; limit: 'storage' | 'monthly' | 'youtube_imports' | 'youtube_paused' }
  | { kind: 'server_file_too_large'; params: Record<string, unknown> }
  | { kind: 'compression'; failure: CompressionFailure }
  | { kind: 'unexpected'; message: string };

export type UploadWarning =
  | 'videos.upload.warning.tagsFailed'
  | 'youtubeDescription:unavailable'
  | 'youtubeDescription:tooLarge'
  | 'youtubeDescription:tagsAndDescription';

export type CompressedSizes = { before: number; after: number };

/** Exactly one stage at a time: no "succeeded with an error" or "compressing after acceptance". */
export type UploadState =
  | { phase: 'editing'; error: UploadError | null; compressedSizes: CompressedSizes | null }
  | { phase: 'compressing'; progress: number }
  | { phase: 'uploading'; progress: number; compressedSizes: CompressedSizes | null }
  | { phase: 'accepted'; warning: UploadWarning | null; compressedSizes: CompressedSizes | null };

export type UploadAction =
  | { type: 'edit' }
  | { type: 'failed'; error: UploadError }
  | { type: 'compressionStarted' }
  | { type: 'compressionFinished'; sizes: CompressedSizes }
  | { type: 'uploadStarted' }
  | { type: 'progress'; percent: number }
  | { type: 'accepted'; warning: UploadWarning | null }
  | { type: 'reset' };

export const initialUploadState: UploadState = { phase: 'editing', error: null, compressedSizes: null };

const sizesOf = (state: UploadState) => ('compressedSizes' in state ? state.compressedSizes : null);

export function uploadReducer(state: UploadState, action: UploadAction): UploadState {
  switch (action.type) {
    case 'edit':
      // A new file or preset invalidates the previous compression result and message.
      return state.phase === 'compressing' || state.phase === 'uploading' ? state : initialUploadState;
    case 'failed':
      return { phase: 'editing', error: action.error, compressedSizes: sizesOf(state) };
    case 'compressionStarted':
      return { phase: 'compressing', progress: 0 };
    case 'compressionFinished':
      return state.phase === 'compressing' ? { phase: 'uploading', progress: 0, compressedSizes: action.sizes } : state;
    case 'uploadStarted':
      return state.phase === 'uploading' ? state : { phase: 'uploading', progress: 0, compressedSizes: null };
    case 'progress':
      return state.phase === 'compressing' || state.phase === 'uploading' ? { ...state, progress: action.percent } : state;
    case 'accepted':
      return { phase: 'accepted', warning: action.warning, compressedSizes: sizesOf(state) };
    case 'reset':
      return initialUploadState;
  }
}

const validationMessages = {
  no_file: 'videos.upload.validation.noFile',
  invalid_file_type: 'videos.upload.validation.invalidFileType',
  file_too_large: 'videos.upload.validation.fileTooLarge',
  no_youtube_url: 'videos.upload.validation.noYoutubeUrl',
  no_title: 'videos.upload.validation.noTitle',
} as const satisfies Record<UploadFailure, string>;

const quotaMessages = {
  storage: 'videos.upload.validation.storageLimitExceeded',
  monthly: 'videos.upload.validation.monthlyUploadLimitExceeded',
  youtube_imports: 'videos.upload.validation.youtubeImportLimitExceeded',
  youtube_paused: 'videos.upload.validation.youtubeImportPaused',
} as const satisfies Record<Extract<UploadError, { kind: 'quota' }>['limit'], string>;

const compressionMessages = {
  unsupported: 'videos.upload.compression.unsupported',
  unsupportedFile: 'videos.upload.compression.unsupportedFile',
  failed: 'videos.upload.compression.failed',
  noSpace: 'videos.upload.compression.noSpace',
  tooLarge: 'videos.upload.compression.tooLarge',
  canceled: 'videos.upload.compression.canceled',
} as const satisfies Record<CompressionFailure, string>;

/** The single place that turns a typed error into an i18n key and its params. */
export function uploadErrorMessage(error: UploadError): { key: string; params: Record<string, unknown> } {
  switch (error.kind) {
    case 'validation':
      return { key: validationMessages[error.failure], params: error.maxSizeMb === undefined ? {} : { max_size_mb: error.maxSizeMb } };
    case 'quota':
      return { key: quotaMessages[error.limit], params: {} };
    case 'server_file_too_large':
      return { key: validationMessages.file_too_large, params: error.params };
    case 'compression':
      return { key: compressionMessages[error.failure], params: {} };
    case 'unexpected':
      return { key: error.message, params: {} };
  }
}

/** Compression throws `videos.upload.compression.<reason>` codes or an AbortError. */
export function compressionError(error: unknown): UploadError {
  if (error instanceof DOMException && error.name === 'AbortError') return { kind: 'compression', failure: 'canceled' };
  const reason = error instanceof Error ? error.message.replace(/^videos\.upload\.compression\./, '') : '';
  const failure = compressionFailures.find(f => f === reason) ?? 'failed';
  return { kind: 'compression', failure };
}

import { prepareVideoUpload as prepare, runUploadWorkflow as run } from '../application/video-upload';
import { uploadErrorMessage } from './videoUploadState';
import type { UploadDraft, UploadApi, PreparedUpload as ApplicationUpload } from '../application/video-upload';
export type { UploadSourceMode } from '../application/video-upload';

/** Browser File is adapted at the UI boundary; application contracts are structural. */
export type PreparedUpload = ApplicationUpload<File>;
export function prepareVideoUpload(input: UploadDraft<File>) {
  const result = prepare(input);
  if (result.isValid) return result;
  const { key, params } = uploadErrorMessage({ kind: 'validation', failure: result.error, maxSizeMb: result.maxSizeMb });
  return { isValid: false as const, error: key, ...(result.maxSizeMb === undefined ? {} : { errorParams: params }) };
}
export async function runUploadWorkflow(upload: PreparedUpload, tagIds: number[], api: UploadApi<File>, onProgress?: (percent: number) => void) {
  const warning = await run(upload, tagIds, api, onProgress);
  return warning === 'tags_failed' ? 'videos.upload.warning.tagsFailed' as const
    : warning === 'description_failed' ? 'youtubeDescription:unavailable' as const
    : warning === 'description_too_large' ? 'youtubeDescription:tooLarge' as const
    : warning === 'tags_and_description_failed' ? 'youtubeDescription:tagsAndDescription' as const : null;
}

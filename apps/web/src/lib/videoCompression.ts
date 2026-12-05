import type { CompressionPreset, CompressedVideo } from './videoCompressionSettings';
export type { CompressionPreset } from './videoCompressionSettings';

export function supportsVideoCompression(): boolean {
  return globalThis.isSecureContext === true && typeof Worker !== 'undefined'
    && typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined'
    && typeof navigator.storage?.getDirectory === 'function';
}

/** Load worker orchestration only when a file is actually compressed. */
export async function compressVideo(
  file: File,
  preset: CompressionPreset,
  options: { signal: AbortSignal; onProgress: (percent: number) => void; maxBytes: number },
): Promise<CompressedVideo> {
  options.signal.throwIfAborted();
  if (!supportsVideoCompression()) throw new Error('videos.upload.compression.unsupported');
  const { compressVideoWithWorker } = await import('./videoCompressionWorker').catch(cause => {
    options.signal.throwIfAborted();
    throw new Error('videos.upload.compression.failed', { cause });
  });
  return compressVideoWithWorker(file, preset, options);
}

/** Maximum combined Description size in Unicode code points; never truncate source text. */
export const MAX_DESCRIPTION_CHARACTERS = 100_000;
const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
export function validateYoutubeDescription(value: unknown): string {
  if (typeof value !== 'string' || value.includes('\u0000') || /[\uD800-\uDFFF]/u.test(value) || Array.from(value).length > MAX_DESCRIPTION_CHARACTERS) {
    throw new Error('Invalid YouTube description');
  }
  return value;
}
export function descriptionAppendix(videoId: string, description: string): string {
  if (!videoIdPattern.test(videoId)) throw new Error('Invalid YouTube video identity');
  return `\n\n--- YouTube: https://www.youtube.com/watch?v=${videoId} ---\n\n${validateYoutubeDescription(description)}`;
}
export function validDescriptionVideoId(value: string): boolean { return videoIdPattern.test(value); }

export type YoutubeDescriptionImportStatus = 'imported' | 'empty' | 'unavailable' | 'too_large';

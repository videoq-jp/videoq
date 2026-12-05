/** Internal import capability: encrypted credentials never become an API/MCP output. */
export interface YoutubeDescriptionRepository {
  source(videoId: number, userId: string): Promise<{ youtubeVideoId: string; encryptedKey: string | null } | null>;
  /** Append to the latest text atomically; identical imports are harmless. */
  append(videoId: number, userId: string, youtubeVideoId: string, text: string): Promise<'appended' | 'unchanged' | 'too_long' | 'missing'>;
}

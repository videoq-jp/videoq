import type { PublicCourseStatus, PublicCourseTier, PublicCourseVideoFacts } from '@videoq/domain/public-course';

export type PublicCourseRow = {
  courseId: number;
  slug: string;
  status: PublicCourseStatus;
  tier: PublicCourseTier;
  indexable: boolean;
  publishedAt: string;
  statusReason: string;
  statusChangedAt: string;
};

export type PublicCourseFactsRow = {
  ownerId: string;
  name: string;
  description: string;
  managedByLms: boolean;
  nativeAccessDisabled: boolean;
  videos: PublicCourseVideoFacts[];
  optedOutChannels: string[];
  publisherAllowed: boolean;
  current: PublicCourseRow | null;
};

export type YoutubePublicationMetadata = {
  youtubeVideoId: string;
  /** Absent from the YouTube Data API response: deleted, private or unknown. */
  missing: boolean;
  channelId: string | null;
  embeddable: boolean | null;
  privacyStatus: string | null;
  /** YouTube "Made for Kids" (#2204); null when unknown. */
  madeForKids: boolean | null;
};

/** Public courses (#2175). Owner-scoped methods return null/false for other users' courses. */
export interface PublicCourseRepository {
  /** Everything the eligibility rules need, or null when the course is missing or not the owner's. */
  facts(courseId: number, ownerId: string | null): Promise<PublicCourseFactsRow | null>;
  /** Insert or re-publish with a slug; `slug_taken` when another course uses it. */
  publish(input: { courseId: number; ownerId: string; slug: string; tier: PublicCourseTier; indexable: boolean }): Promise<'published' | 'slug_taken' | 'not_found' | 'suspended'>;
  /** Owner or system unpublish; a suspended course stays suspended. */
  unpublish(courseId: number, ownerId: string | null, reason: string): Promise<boolean>;
  /** Recompute stored tier/indexable after a re-check. */
  updateDerived(courseId: number, tier: PublicCourseTier, indexable: boolean): Promise<void>;
  /** Published courses after `afterCourseId`, oldest ID first, for the daily re-check. */
  publishedCourses(afterCourseId: number, limit: number): Promise<{ courseId: number; ownerId: string }[]>;
  /** YouTube video IDs in the course whose metadata is unchecked or older than `checkedBefore`. */
  staleMetadata(courseId: number, checkedBefore: string): Promise<string[]>;
  /** YouTube video IDs (any video, any course) whose stored metadata predates `checkedBefore`, oldest first (#2203). */
  staleStoredMetadata(checkedBefore: string, limit: number): Promise<string[]>;
  /** Clear stored metadata older than `checkedBefore` (#2203); returns the number of video rows cleared. */
  clearExpiredMetadata(checkedBefore: string): Promise<number>;
  /** Store metadata on every video row with the same YouTube video ID. */
  recordMetadata(rows: YoutubePublicationMetadata[], checkedAt: string): Promise<void>;
  /** Facts for the owner's videos (e.g. before adding them to a public course), with opted-out channels among them. */
  videoFacts(ownerId: string, videoIds: number[]): Promise<{ videos: PublicCourseVideoFacts[]; optedOutChannels: string[] }>;
  /** A published course by slug (case-insensitive), for public pages and public chat. */
  resolvePublished(slug: string): Promise<{ courseId: number; ownerId: string; dailyAnswerCap: number | null } | null>;
  /** Daily answer cap of a published course (null: default), or undefined when not published. */
  answerCap(courseId: number): Promise<number | null | undefined>;
  /** Indexable published courses for the sitemap, most recently changed first. */
  indexable(limit: number): Promise<{ slug: string; lastModified: string }[]>;
  /** Channels the user verified through Google OAuth (#2176) at or after `verifiedSince` (#2202). */
  verifiedChannels(userId: string, verifiedSince: string): Promise<{ channelId: string; verifiedAt: string }[]>;
  /** Delete verifications older than `verifiedBefore` (#2202); returns the affected owners. */
  deleteExpiredVerifications(verifiedBefore: string): Promise<string[]>;
  addVerifiedChannels(userId: string, channelIds: string[]): Promise<void>;
  removeVerifiedChannel(userId: string, channelId: string): Promise<boolean>;
  /** The owner's published courses, to recompute their tier after channel changes. */
  publishedCoursesOf(ownerId: string): Promise<number[]>;
  isPublisher(userId: string): Promise<boolean>;
  setPublisher(userId: string, allowed: boolean): Promise<boolean>;
}

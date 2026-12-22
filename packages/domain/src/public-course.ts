/**
 * Public courses (#2175): free, listed courses that search engines may index.
 * They are separate from share links (`share_slug`), which stay a paid, unlisted feature.
 */

/** No row means the course is not public. */
export type PublicCourseStatus = "published" | "owner_unpublished" | "suspended";
/** `owner_verified` only when every video is from a channel the owner verified (#2176). */
export type PublicCourseTier = "owner_verified" | "third_party";

/** Rollout stage (#2181): `off` disables the feature, `allowlist` admits listed publishers. */
export type PublicCourseStage = "off" | "allowlist" | "open";

export function publicCourseStage(value: string | undefined | null): PublicCourseStage {
  const text = value?.trim();
  return text === "allowlist" || text === "open" ? text : "off";
}

/** Search indexing is a separate switch so stage 0 can publish without being indexed. */
export function publicCourseIndexingEnabled(value: string | undefined | null): boolean {
  return value?.trim() === "on";
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED = new Set(["about", "admin", "api", "help", "login", "settings", "share", "signup", "new", "sitemap", "c"]);

export const INVALID_PUBLIC_SLUG_MESSAGE = "Public course URL must be 3-64 chars of lowercase letters, numbers, or hyphens";
export const RESERVED_PUBLIC_SLUG_MESSAGE = "This public course URL is reserved";
export const PUBLIC_SLUG_IN_USE_MESSAGE = "This public course URL is already in use";

export function normalizePublicCourseSlug(raw: string): { slug: string } | { error: string } {
  const slug = raw.trim().toLowerCase();
  if (slug.length < 3 || slug.length > 64 || !SLUG_PATTERN.test(slug)) return { error: INVALID_PUBLIC_SLUG_MESSAGE };
  if (RESERVED.has(slug)) return { error: RESERVED_PUBLIC_SLUG_MESSAGE };
  return { slug };
}

export type PublicCourseVideoFacts = {
  videoId: number;
  sourceType: string;
  status: string;
  youtubeVideoId: string;
  youtubeChannelId: string | null;
  /** From the YouTube Data API; null until checked. */
  youtubeEmbeddable: boolean | null;
  youtubePrivacyStatus: string | null;
  /** YouTube's Made for Kids flag (#2204); null until checked. */
  youtubeMadeForKids: boolean | null;
  /** Set when the YouTube Data API stopped returning the video. */
  youtubeMissing: boolean;
};

export type PublicCourseFacts = {
  managedByLms: boolean;
  nativeAccessDisabled: boolean;
  description: string;
  videos: PublicCourseVideoFacts[];
  optedOutChannels: ReadonlySet<string>;
  publisherAllowed: boolean;
};

export type PublicCourseFailure =
  | { code: "PUBLISHER_NOT_ALLOWED" }
  | { code: "LMS_MANAGED" }
  | { code: "DESCRIPTION_REQUIRED" }
  | { code: "NO_VIDEOS" }
  | { code: "NOT_YOUTUBE"; videoIds: number[] }
  | { code: "NOT_READY"; videoIds: number[] }
  | { code: "METADATA_UNCHECKED"; videoIds: number[] }
  | { code: "NOT_PUBLIC_ON_YOUTUBE"; videoIds: number[] }
  | { code: "NOT_EMBEDDABLE"; videoIds: number[] }
  | { code: "CHANNEL_OPTED_OUT"; videoIds: number[] }
  /** Made for Kids videos stay out of public courses, which store viewers' questions and IPs (decided 2026-12-22). */
  | { code: "MADE_FOR_KIDS"; videoIds: number[] }
  /** Stage 2 admits one public course per owner (#2181). */
  | { code: "OWNER_LIMIT" };

/** Only fully processed videos: captions and the search index are both ready. */
const READY_STATUSES = new Set(["completed"]);

/**
 * Every condition that must hold for a course to be public (#2175 §5.2).
 * Only public, embeddable YouTube videos qualify: unlisted and private videos restrict
 * reception (Copyright Act Enforcement Order art. 7-4(1)(i)), and the free tier is
 * limited to YouTube imports. Made for Kids videos are excluded too: YouTube API Services Developer
 * Policies III.E forbid tracking on such embeds, and public course pages keep viewers' questions and IPs.
 * Returns all failures so the owner can fix them at once.
 */
export function videoFailures(videos: readonly PublicCourseVideoFacts[], optedOut: ReadonlySet<string>): PublicCourseFailure[] {
  const failures: PublicCourseFailure[] = [];
  const pick = (code: Exclude<PublicCourseFailure["code"], "PUBLISHER_NOT_ALLOWED" | "LMS_MANAGED" | "DESCRIPTION_REQUIRED" | "NO_VIDEOS" | "OWNER_LIMIT">,
    predicate: (video: PublicCourseVideoFacts) => boolean) => {
    const videoIds = videos.filter(predicate).map(video => video.videoId);
    if (videoIds.length) failures.push({ code, videoIds });
  };
  const youtube = (video: PublicCourseVideoFacts) => video.sourceType === "youtube";
  pick("NOT_YOUTUBE", video => !youtube(video));
  pick("NOT_READY", video => youtube(video) && !READY_STATUSES.has(video.status));
  pick("METADATA_UNCHECKED", video => youtube(video) && !video.youtubeMissing
    && (video.youtubeEmbeddable === null || video.youtubePrivacyStatus === null || video.youtubeMadeForKids === null));
  pick("NOT_PUBLIC_ON_YOUTUBE", video => youtube(video)
    && (video.youtubeMissing || (video.youtubePrivacyStatus !== null && video.youtubePrivacyStatus !== "public")));
  pick("NOT_EMBEDDABLE", video => youtube(video) && !video.youtubeMissing && video.youtubeEmbeddable === false);
  pick("CHANNEL_OPTED_OUT", video => video.youtubeChannelId !== null && optedOut.has(video.youtubeChannelId));
  pick("MADE_FOR_KIDS", video => youtube(video) && !video.youtubeMissing && video.youtubeMadeForKids === true);
  return failures;
}

export function publicCourseFailures(facts: PublicCourseFacts): PublicCourseFailure[] {
  const failures: PublicCourseFailure[] = [];
  if (!facts.publisherAllowed) failures.push({ code: "PUBLISHER_NOT_ALLOWED" });
  if (facts.managedByLms || facts.nativeAccessDisabled) failures.push({ code: "LMS_MANAGED" });
  if (!facts.description.trim()) failures.push({ code: "DESCRIPTION_REQUIRED" });
  if (facts.videos.length === 0) failures.push({ code: "NO_VIDEOS" });
  failures.push(...videoFailures(facts.videos, facts.optedOutChannels));
  return failures;
}

/** Owner-verified only when every video's channel is among the owner's verified channels. */
export function publicCourseTier(videos: readonly PublicCourseVideoFacts[], verifiedChannels: ReadonlySet<string>): PublicCourseTier {
  return videos.length > 0 && videos.every(video => video.youtubeChannelId !== null && verifiedChannels.has(video.youtubeChannelId))
    ? "owner_verified" : "third_party";
}

/** Provisional thresholds (#2172 §10) that keep thin pages out of search results. */
export const PUBLIC_COURSE_INDEX_MIN_DESCRIPTION = 300;
export const PUBLIC_COURSE_INDEX_MIN_VIDEOS = 3;

export function publicCourseIndexable(input: {
  status: PublicCourseStatus;
  indexingEnabled: boolean;
  description: string;
  videoCount: number;
}): boolean {
  return input.status === "published" && input.indexingEnabled
    && Array.from(input.description.trim()).length >= PUBLIC_COURSE_INDEX_MIN_DESCRIPTION
    && input.videoCount >= PUBLIC_COURSE_INDEX_MIN_VIDEOS;
}

/** Per-owner cap on published courses (#2181); unset or invalid means no cap. */
export function publicCoursePerOwnerLimit(value: string | undefined | null): number | null {
  const text = value?.trim();
  if (!text || !/^\d+$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * A channel verification lasts this long (#2202). YouTube API Services Developer Policies
 * III.E.4 allow Authorized Data for at most 30 days; no token is kept to refresh it, so the
 * owner verifies again.
 */
export const YOUTUBE_CHANNEL_VERIFICATION_DAYS = 30;

/** Verifications at or after this instant are still valid. */
export function youtubeChannelVerifiedSince(now: Date): string {
  return new Date(now.getTime() - YOUTUBE_CHANNEL_VERIFICATION_DAYS * 86_400_000).toISOString();
}

/** When a verification made at `verifiedAt` stops counting. */
export function youtubeChannelVerificationExpiresAt(verifiedAt: string): string {
  return new Date(new Date(verifiedAt).getTime() + YOUTUBE_CHANNEL_VERIFICATION_DAYS * 86_400_000).toISOString();
}

/**
 * YouTube video metadata fetched with the API key (channel ID, embeddable, privacy) is
 * Non-Authorized Data: Developer Policies III.E.4 allow it for at most 30 days (#2203).
 * The daily run refreshes rows older than the refresh age, leaving room for failed days,
 * and clears whatever is still older than the retention age.
 */
export const YOUTUBE_METADATA_REFRESH_DAYS = 20;
export const YOUTUBE_METADATA_RETENTION_DAYS = 30;

/** Re-check YouTube metadata older than this before relying on it. */
export const PUBLIC_COURSE_METADATA_MAX_AGE_DAYS = 7;

/**
 * Public course chat reuses the share-link access path (anonymous askers, empty questioner
 * fields, visitor conversations). The access token carries a prefix that no share slug can
 * contain, so the two namespaces never collide (#2177).
 */
export const PUBLIC_ACCESS_PREFIX = "public:";

export function publicAccessToken(slug: string): string {
  return PUBLIC_ACCESS_PREFIX + slug;
}

export function publicSlugFromAccessToken(token: string | null | undefined): string | null {
  if (!token?.startsWith(PUBLIC_ACCESS_PREFIX)) return null;
  const normalized = normalizePublicCourseSlug(token.slice(PUBLIC_ACCESS_PREFIX.length));
  return "slug" in normalized ? normalized.slug : null;
}

/** Provisional per-course daily answer cap (#2172 §10); `public_courses.daily_answer_cap` overrides it. */
export const PUBLIC_COURSE_DAILY_ANSWER_CAP = 200;
/** Provisional operator-wide daily cap on public-course answers when the env does not set one. */
export const PUBLIC_COURSES_GLOBAL_DAILY_ANSWER_CAP = 2000;

/**
 * Quotation limits for public courses (#2196 B1; docs/operations/copyright-47-5-interpretation.md).
 * Applied on the server to everything a public-course viewer receives: streamed chat events and
 * redisplayed conversations. Owner courses and share links are not limited here.
 * Length is counted in Unicode code points (`Array.from`), so a surrogate pair counts once.
 */
export const PUBLIC_QUOTE_MAX_CODE_POINTS = 200;
/** Distinct cited excerpts (sources) shown for one answer on a public course. */
export const PUBLIC_QUOTE_MAX_EXCERPTS = 5;
/** Appended when text was cut, so the viewer can tell the quotation is partial. */
export const PUBLIC_QUOTE_TRUNCATION_MARK = '…';

/** Cuts `text` to the public limit; the mark is added only when something was removed. */
export function truncatePublicQuote(text: string): { text: string; truncated: boolean } {
  const points = Array.from(text);
  if (points.length <= PUBLIC_QUOTE_MAX_CODE_POINTS) return { text, truncated: false };
  return { text: points.slice(0, PUBLIC_QUOTE_MAX_CODE_POINTS).join('') + PUBLIC_QUOTE_TRUNCATION_MARK, truncated: true };
}

type QuotedAnswer = { segments: Array<{ text: string; sourceIds: number[] }>; sources: Array<{ id: number; title: string }> };

/**
 * Keeps the first `PUBLIC_QUOTE_MAX_EXCERPTS` sources in citation order (then source order),
 * drops citations to the rest and truncates source titles. Answer text is not rewritten.
 */
export function limitPublicAnswer<T extends QuotedAnswer>(answer: T): T {
  const order = [...answer.segments.flatMap(segment => segment.sourceIds), ...answer.sources.map(source => source.id)];
  const kept = new Set<number>();
  for (const id of order) if (kept.size < PUBLIC_QUOTE_MAX_EXCERPTS && answer.sources.some(source => source.id === id)) kept.add(id);
  return {
    ...answer,
    segments: answer.segments.map(segment => ({ ...segment, sourceIds: segment.sourceIds.filter(id => kept.has(id)) })),
    sources: answer.sources.filter(source => kept.has(source.id)).map(source => ({ ...source, title: truncatePublicQuote(source.title).text })),
  };
}

type StreamEvent =
  | { type: 'source'; source: { id: number; title: string } }
  | { type: 'citation'; segmentIndex: number; sourceId: number }
  | { type: 'searching'; query: string }
  | { type: 'searchCompleted'; query: string }
  | { type: string };

/**
 * Stateful filter for one streamed answer. Returns the event to send, or null to drop it.
 * The first `PUBLIC_QUOTE_MAX_EXCERPTS` distinct sources seen (as a source or a citation) are kept.
 */
export function createPublicQuoteLimiter() {
  const kept = new Set<number>();
  const admit = (id: number) => {
    if (kept.has(id)) return true;
    if (kept.size >= PUBLIC_QUOTE_MAX_EXCERPTS) return false;
    kept.add(id);
    return true;
  };
  return <E extends StreamEvent>(event: E): E | null => {
    if (event.type === 'source' && 'source' in event) {
      return admit(event.source.id) ? { ...event, source: { ...event.source, title: truncatePublicQuote(event.source.title).text } } : null;
    }
    if (event.type === 'citation' && 'sourceId' in event) return admit(event.sourceId) ? event : null;
    if ((event.type === 'searching' || event.type === 'searchCompleted') && 'query' in event) {
      return { ...event, query: truncatePublicQuote(event.query).text };
    }
    return event;
  };
}

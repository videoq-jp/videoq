import {
  normalizePublicCourseSlug,
  publicCourseFailures,
  publicCourseIndexable,
  publicCourseTier,
  videoFailures,
  youtubeChannelVerifiedSince,
  PUBLIC_COURSE_METADATA_MAX_AGE_DAYS,
  YOUTUBE_METADATA_REFRESH_DAYS,
  YOUTUBE_METADATA_RETENTION_DAYS,
  PUBLIC_SLUG_IN_USE_MESSAGE,
  type PublicCourseFailure,
  type PublicCourseStage,
} from '@videoq/domain/public-course';
import type { PublicCourseRepository, PublicCourseRow, YoutubePublicationMetadata } from '../../persistence/contracts/public-course-repository';

export type PublicCourseDependencies = {
  repository: PublicCourseRepository;
  stage: PublicCourseStage;
  indexingEnabled: boolean;
  /** Stage 2 cap on each owner's published courses (#2181); null for no cap. */
  perOwnerLimit?: number | null;
  /** YouTube Data API lookup; undefined when no key is configured. */
  fetchMetadata?: (youtubeVideoIds: string[]) => Promise<YoutubePublicationMetadata[]>;
  /** Channels the owner verified through YouTube OAuth (#2176). */
  verifiedChannels(ownerId: string): Promise<string[]>;
  now(): Date;
};

export type PublicCourseState = {
  stage: PublicCourseStage;
  public: PublicCourseRow | null;
  failures: PublicCourseFailure[];
};

const BATCH = 50;

export type PublishResult =
  | { kind: 'published'; state: PublicCourseState }
  | { kind: 'not_found' }
  | { kind: 'suspended' }
  | { kind: 'bad_request' | 'conflict'; message: string }
  | { kind: 'ineligible'; failures: PublicCourseFailure[] };

export function createPublicCourseService(deps: PublicCourseDependencies) {
  const { repository } = deps;
  const checkedBefore = () => new Date(deps.now().getTime() - PUBLIC_COURSE_METADATA_MAX_AGE_DAYS * 86_400_000).toISOString();

  /**
   * Refresh stale YouTube facts before relying on them; a provider failure keeps the old facts.
   * Returns how many video IDs were refreshed.
   */
  async function refreshMetadata(youtubeVideoIds: string[]) {
    if (!deps.fetchMetadata || !youtubeVideoIds.length) return 0;
    let refreshed = 0;
    for (let start = 0; start < youtubeVideoIds.length; start += BATCH) {
      try {
        const batch = youtubeVideoIds.slice(start, start + BATCH);
        await repository.recordMetadata(await deps.fetchMetadata(batch), deps.now().toISOString());
        refreshed += batch.length;
      } catch (error) {
        console.warn(JSON.stringify({ event: 'public_course_metadata_failed', code: error instanceof Error ? error.message : 'UNKNOWN' }));
        break;
      }
    }
    return refreshed;
  }

  async function evaluate(courseId: number, ownerId: string | null) {
    await refreshMetadata(await repository.staleMetadata(courseId, checkedBefore()));
    const facts = await repository.facts(courseId, ownerId);
    if (!facts) return null;
    const publisherAllowed = deps.stage === 'open' || (deps.stage === 'allowlist' && facts.publisherAllowed);
    const failures = publicCourseFailures({ ...facts, optedOutChannels: new Set(facts.optedOutChannels), publisherAllowed });
    const tier = publicCourseTier(facts.videos, new Set(await deps.verifiedChannels(facts.ownerId)));
    const indexable = publicCourseIndexable({ status: 'published', indexingEnabled: deps.indexingEnabled, description: facts.description, videoCount: facts.videos.length });
    return { facts, failures, tier, indexable };
  }

  async function status(userId: string, courseId: number): Promise<PublicCourseState | { notFound: true }> {
    if (deps.stage === 'off') return { notFound: true };
    const result = await evaluate(courseId, userId);
    if (!result) return { notFound: true };
    return { stage: deps.stage, public: result.facts.current, failures: result.failures };
  }

  async function publish(userId: string, courseId: number, rawSlug: string): Promise<PublishResult> {
    if (deps.stage === 'off') return { kind: 'not_found' };
    const normalized = normalizePublicCourseSlug(rawSlug);
    if ('error' in normalized) return { kind: 'bad_request', message: normalized.error };
    const result = await evaluate(courseId, userId);
    if (!result) return { kind: 'not_found' };
    const failures = [...result.failures];
    if (deps.perOwnerLimit) {
      const others = (await repository.publishedCoursesOf(userId)).filter(id => id !== courseId);
      if (others.length >= deps.perOwnerLimit) failures.push({ code: 'OWNER_LIMIT' });
    }
    if (failures.length) return { kind: 'ineligible', failures };
    const outcome = await repository.publish({ courseId, ownerId: userId, slug: normalized.slug, tier: result.tier, indexable: result.indexable });
    if (outcome === 'not_found') return { kind: 'not_found' };
    if (outcome === 'slug_taken') return { kind: 'conflict', message: PUBLIC_SLUG_IN_USE_MESSAGE };
    if (outcome === 'suspended') return { kind: 'suspended' };
    const state = await status(userId, courseId);
    return 'notFound' in state ? { kind: 'not_found' } : { kind: 'published', state };
  }

  async function unpublish(userId: string, courseId: number) {
    if (deps.stage === 'off') return { notFound: true } as const;
    const facts = await repository.facts(courseId, userId);
    if (!facts) return { notFound: true } as const;
    await repository.unpublish(courseId, userId, 'OWNER');
    return { ok: true as const };
  }

  /**
   * Refuse videos that would make a published course ineligible (#2175 §5.2).
   * Returns null when the course is not published or every video qualifies.
   */
  async function guardAddVideos(userId: string, courseId: number, videoIds: number[]): Promise<{ publicCourseIneligible: PublicCourseFailure[] } | null> {
    if (deps.stage === 'off' || !videoIds.length) return null;
    const facts = await repository.facts(courseId, userId);
    if (!facts?.current || facts.current.status !== 'published') return null;
    const before = await repository.videoFacts(userId, videoIds);
    await refreshMetadata([...new Set(before.videos.filter(video => video.sourceType === 'youtube').map(video => video.youtubeVideoId))]);
    const after = await repository.videoFacts(userId, videoIds);
    const failures = videoFailures(after.videos, new Set(after.optedOutChannels));
    return failures.length ? { publicCourseIneligible: failures } : null;
  }

  /** Daily: unpublish courses that stopped qualifying, refresh tier and indexing otherwise. */
  async function recheckPublished(limit = 200) {
    const summary = { checked: 0, unpublished: 0 };
    // Turning the feature off hides public pages; it must not mass-unpublish courses.
    if (deps.stage === 'off') return summary;
    let after = 0;
    while (summary.checked < limit) {
      const page = await repository.publishedCourses(after, Math.min(50, limit - summary.checked));
      if (!page.length) break;
      for (const { courseId } of page) {
        after = courseId;
        summary.checked += 1;
        const result = await evaluate(courseId, null);
        if (!result) continue;
        if (result.failures.length) {
          await repository.unpublish(courseId, null, result.failures.map(failure => failure.code).join(','));
          summary.unpublished += 1;
        } else {
          await repository.updateDerived(courseId, result.tier, result.indexable);
        }
      }
    }
    return summary;
  }

  /** After the owner verifies or removes a channel, recompute their published courses' tier (#2176). */
  async function refreshOwnerCourses(ownerId: string) {
    for (const courseId of await repository.publishedCoursesOf(ownerId)) {
      const result = await evaluate(courseId, ownerId);
      if (result && !result.failures.length) await repository.updateDerived(courseId, result.tier, result.indexable);
    }
  }

  /**
   * Daily: delete channel verifications past their 30 days (#2202) and recompute the owners'
   * published courses, so a lapsed owner_verified course stops showing descriptions.
   */
  async function expireChannelVerifications() {
    const owners = await repository.deleteExpiredVerifications(youtubeChannelVerifiedSince(deps.now()));
    for (const ownerId of owners) await refreshOwnerCourses(ownerId);
    return { expiredOwners: owners.length };
  }

  /**
   * Daily: keep stored YouTube metadata within 30 days (#2203). Rows older than the refresh age
   * are fetched again; whatever is still older than the retention age (no API key, provider
   * failures, more rows than `limit`) is cleared. Runs even while public courses are off,
   * because the stored data still has to respect the limit.
   */
  async function refreshStoredMetadata(limit = 1000) {
    const now = deps.now().getTime();
    const refreshBefore = new Date(now - YOUTUBE_METADATA_REFRESH_DAYS * 86_400_000).toISOString();
    const retainAfter = new Date(now - YOUTUBE_METADATA_RETENTION_DAYS * 86_400_000).toISOString();
    const refreshed = await refreshMetadata(await repository.staleStoredMetadata(refreshBefore, limit));
    const cleared = await repository.clearExpiredMetadata(retainAfter);
    return { metadataRefreshed: refreshed, metadataCleared: cleared };
  }

  return { status, publish, unpublish, guardAddVideos, recheckPublished, refreshOwnerCourses, expireChannelVerifications, refreshStoredMetadata };
}

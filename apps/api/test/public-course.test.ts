import { describe, expect, it, vi } from 'vitest';
import {
  normalizePublicCourseSlug,
  publicCourseFailures,
  publicCourseIndexable,
  publicCourseStage,
  publicCourseTier,
  type PublicCourseVideoFacts,
} from '@videoq/domain/public-course';
import { createPublicCourseService, type PublicCourseDependencies } from '../src/features/public-courses/service';
import type { PublicCourseFactsRow, PublicCourseRepository } from '../src/persistence/contracts/public-course-repository';
import { fetchYoutubePublicationMetadata } from '../src/integrations/youtube-publication-metadata';

const video = (over: Partial<PublicCourseVideoFacts> = {}): PublicCourseVideoFacts => ({
  videoId: 1, sourceType: 'youtube', status: 'completed', youtubeVideoId: 'abcdefghijk', youtubeChannelId: 'UCowner',
  youtubeEmbeddable: true, youtubePrivacyStatus: 'public', youtubeMadeForKids: false, youtubeMissing: false, ...over,
});
const facts = (over: Partial<Parameters<typeof publicCourseFailures>[0]> = {}) => ({
  managedByLms: false, nativeAccessDisabled: false, description: 'A course', videos: [video()],
  optedOutChannels: new Set<string>(), publisherAllowed: true, ...over,
});

describe('public course rules (#2175)', () => {
  it('parses the per-owner limit', async () => {
    const { publicCoursePerOwnerLimit } = await import('@videoq/domain/public-course');
    expect(publicCoursePerOwnerLimit(undefined)).toBeNull();
    expect(publicCoursePerOwnerLimit('1')).toBe(1);
    expect(publicCoursePerOwnerLimit('0')).toBeNull();
    expect(publicCoursePerOwnerLimit('one')).toBeNull();
  });

  it('keeps the feature off unless a stage is set', () => {
    expect(publicCourseStage(undefined)).toBe('off');
    expect(publicCourseStage('Open')).toBe('off');
    expect(publicCourseStage('allowlist')).toBe('allowlist');
    expect(publicCourseStage('open')).toBe('open');
  });

  it('normalizes slugs and rejects reserved or malformed ones', () => {
    expect(normalizePublicCourseSlug('  Intro-To-AI ')).toEqual({ slug: 'intro-to-ai' });
    expect(normalizePublicCourseSlug('ab')).toHaveProperty('error');
    expect(normalizePublicCourseSlug('a--b')).toHaveProperty('error');
    expect(normalizePublicCourseSlug('sitemap')).toHaveProperty('error');
  });

  it('accepts a course of public, embeddable, processed YouTube videos', () => {
    expect(publicCourseFailures(facts())).toEqual([]);
  });

  it('reports every failing condition with the affected videos', () => {
    const failures = publicCourseFailures(facts({
      publisherAllowed: false, managedByLms: true, description: '  ',
      optedOutChannels: new Set(['UCblocked']),
      videos: [
        video({ videoId: 1, sourceType: 'uploaded' }),
        video({ videoId: 2, status: 'processing' }),
        video({ videoId: 3, youtubeEmbeddable: null, youtubePrivacyStatus: null }),
        video({ videoId: 4, youtubePrivacyStatus: 'unlisted' }),
        video({ videoId: 5, youtubeMissing: true, youtubePrivacyStatus: 'missing', youtubeEmbeddable: null }),
        video({ videoId: 6, youtubeEmbeddable: false }),
        video({ videoId: 7, youtubeChannelId: 'UCblocked' }),
        video({ videoId: 8, youtubeMadeForKids: true }),
        video({ videoId: 9, youtubeMadeForKids: null }),
      ],
    }));
    expect(failures).toEqual([
      { code: 'PUBLISHER_NOT_ALLOWED' }, { code: 'LMS_MANAGED' }, { code: 'DESCRIPTION_REQUIRED' },
      { code: 'NOT_YOUTUBE', videoIds: [1] }, { code: 'NOT_READY', videoIds: [2] }, { code: 'METADATA_UNCHECKED', videoIds: [3, 9] },
      { code: 'NOT_PUBLIC_ON_YOUTUBE', videoIds: [4, 5] }, { code: 'NOT_EMBEDDABLE', videoIds: [6] }, { code: 'CHANNEL_OPTED_OUT', videoIds: [7] },
      { code: 'MADE_FOR_KIDS', videoIds: [8] },
    ]);
    expect(publicCourseFailures(facts({ videos: [] }))).toEqual([{ code: 'NO_VIDEOS' }]);
  });

  it('is owner-verified only when every channel is verified', () => {
    expect(publicCourseTier([video()], new Set(['UCowner']))).toBe('owner_verified');
    expect(publicCourseTier([video(), video({ youtubeChannelId: 'UCother' })], new Set(['UCowner']))).toBe('third_party');
    expect(publicCourseTier([], new Set(['UCowner']))).toBe('third_party');
  });

  it('indexes only published, substantial courses while indexing is on', () => {
    const base = { status: 'published' as const, indexingEnabled: true, description: 'あ'.repeat(300), videoCount: 3 };
    expect(publicCourseIndexable(base)).toBe(true);
    expect(publicCourseIndexable({ ...base, indexingEnabled: false })).toBe(false);
    expect(publicCourseIndexable({ ...base, description: 'あ'.repeat(299) })).toBe(false);
    expect(publicCourseIndexable({ ...base, videoCount: 2 })).toBe(false);
    expect(publicCourseIndexable({ ...base, status: 'suspended' })).toBe(false);
  });
});

function fakeRepository(row: PublicCourseFactsRow | null) {
  const repository = {
    facts: vi.fn(async () => row),
    publish: vi.fn(async () => 'published' as const),
    unpublish: vi.fn(async () => true),
    updateDerived: vi.fn(async () => undefined),
    publishedCourses: vi.fn(async (after: number) => after === 0 ? [{ courseId: 7, ownerId: 'owner' }] : []),
    staleMetadata: vi.fn(async () => ['abcdefghijk']),
    recordMetadata: vi.fn(async () => undefined),
    videoFacts: vi.fn(async () => ({ videos: [video({ videoId: 9, sourceType: 'uploaded' })], optedOutChannels: [] })),
    isPublisher: vi.fn(async () => true),
    setPublisher: vi.fn(async () => true),
    resolvePublished: vi.fn(async () => null),
    answerCap: vi.fn(async () => null),
    indexable: vi.fn(async () => []),
    verifiedChannels: vi.fn(async () => []),
    deleteExpiredVerifications: vi.fn(async (): Promise<string[]> => []),
    staleStoredMetadata: vi.fn(async (): Promise<string[]> => []),
    clearExpiredMetadata: vi.fn(async () => 0),
    addVerifiedChannels: vi.fn(async () => undefined),
    removeVerifiedChannel: vi.fn(async () => true),
    publishedCoursesOf: vi.fn(async () => [7]),
  } satisfies PublicCourseRepository;
  return repository;
}
const row = (over: Partial<PublicCourseFactsRow> = {}): PublicCourseFactsRow => ({
  ownerId: 'owner', name: 'Course', description: 'A course', managedByLms: false, nativeAccessDisabled: false,
  videos: [video()], optedOutChannels: [], publisherAllowed: true, current: null, ...over,
});
function service(repository: PublicCourseRepository, over: Partial<PublicCourseDependencies> = {}) {
  return createPublicCourseService({
    repository, stage: 'allowlist', indexingEnabled: false, verifiedChannels: async () => [], now: () => new Date('2026-12-19T00:00:00Z'),
    fetchMetadata: vi.fn(async (ids: string[]) => ids.map(id => ({ youtubeVideoId: id, missing: false, channelId: 'UCowner', embeddable: true, privacyStatus: 'public', madeForKids: false }))),
    ...over,
  });
}

describe('public course service', () => {
  it('refreshes stale metadata, then publishes an eligible course', async () => {
    const repository = fakeRepository(row());
    const fetchMetadata = vi.fn(async (ids: string[]) => ids.map(id => ({ youtubeVideoId: id, missing: false, channelId: 'UCowner', embeddable: true, privacyStatus: 'public', madeForKids: false })));
    const result = await service(repository, { fetchMetadata }).publish('owner', 7, 'Intro-AI');
    expect(fetchMetadata).toHaveBeenCalledWith(['abcdefghijk']);
    expect(repository.recordMetadata).toHaveBeenCalled();
    expect(repository.publish).toHaveBeenCalledWith({ courseId: 7, ownerId: 'owner', slug: 'intro-ai', tier: 'third_party', indexable: false });
    expect(result.kind).toBe('published');
  });

  it('refuses publishers outside the allowlist and does nothing while off', async () => {
    const repository = fakeRepository(row({ publisherAllowed: false }));
    expect(await service(repository).publish('owner', 7, 'intro-ai')).toEqual({ kind: 'ineligible', failures: [{ code: 'PUBLISHER_NOT_ALLOWED' }] });
    expect(await service(repository, { stage: 'off' }).publish('owner', 7, 'intro-ai')).toEqual({ kind: 'not_found' });
    expect(repository.publish).not.toHaveBeenCalled();
    expect((await service(repository, { stage: 'open' }).publish('owner', 7, 'intro-ai')).kind).toBe('published');
  });

  it('reports slug conflicts and suspension', async () => {
    const repository = fakeRepository(row());
    repository.publish.mockResolvedValueOnce('slug_taken' as never).mockResolvedValueOnce('suspended' as never);
    expect((await service(repository).publish('owner', 7, 'intro-ai')).kind).toBe('conflict');
    expect((await service(repository).publish('owner', 7, 'intro-ai')).kind).toBe('suspended');
  });

  it('unpublishes courses that stopped qualifying and keeps the rest current', async () => {
    const failing = fakeRepository(row({ videos: [video({ youtubePrivacyStatus: 'private' })] }));
    expect(await service(failing).recheckPublished()).toEqual({ checked: 1, unpublished: 1 });
    expect(failing.unpublish).toHaveBeenCalledWith(7, null, 'NOT_PUBLIC_ON_YOUTUBE');
    const passing = fakeRepository(row());
    await service(passing).recheckPublished();
    expect(passing.updateDerived).toHaveBeenCalledWith(7, 'third_party', false);
    expect(passing.unpublish).not.toHaveBeenCalled();
  });

  it('never mass-unpublishes when the feature is switched off', async () => {
    const repository = fakeRepository(row());
    expect(await service(repository, { stage: 'off' }).recheckPublished()).toEqual({ checked: 0, unpublished: 0 });
    expect(repository.unpublish).not.toHaveBeenCalled();
  });

  it('refuses ineligible videos only for published courses', async () => {
    const draft = fakeRepository(row());
    expect(await service(draft).guardAddVideos('owner', 7, [9])).toBeNull();
    const published = fakeRepository(row({ current: { courseId: 7, slug: 'intro-ai', status: 'published', tier: 'third_party', indexable: false, publishedAt: '', statusReason: '', statusChangedAt: '' } }));
    expect(await service(published).guardAddVideos('owner', 7, [9])).toEqual({ publicCourseIneligible: [{ code: 'NOT_YOUTUBE', videoIds: [9] }] });
  });

  it('marks courses owner-verified from verified channels and refreshes them (#2176)', async () => {
    const repository = fakeRepository(row());
    const verified = service(repository, { verifiedChannels: async () => ['UCowner'] });
    await verified.publish('owner', 7, 'intro-ai');
    expect(repository.publish).toHaveBeenCalledWith(expect.objectContaining({ tier: 'owner_verified' }));
    await verified.refreshOwnerCourses('owner');
    expect(repository.updateDerived).toHaveBeenCalledWith(7, 'owner_verified', false);
  });

  it('expires channel verifications after 30 days and refreshes the owners (#2202)', async () => {
    const repository = fakeRepository(row());
    repository.deleteExpiredVerifications.mockResolvedValue(['owner']);
    expect(await service(repository).expireChannelVerifications()).toEqual({ expiredOwners: 1 });
    expect(repository.deleteExpiredVerifications).toHaveBeenCalledWith('2026-11-19T00:00:00.000Z');
    expect(repository.updateDerived).toHaveBeenCalledWith(7, 'third_party', false);
  });

  it('refreshes stored YouTube metadata after 20 days and clears it after 30 (#2203)', async () => {
    const repository = fakeRepository(row());
    repository.staleStoredMetadata.mockResolvedValue(['abcdefghij0', 'abcdefghij1']);
    repository.clearExpiredMetadata.mockResolvedValue(3);
    expect(await service(repository).refreshStoredMetadata()).toEqual({ metadataRefreshed: 2, metadataCleared: 3 });
    expect(repository.staleStoredMetadata).toHaveBeenCalledWith('2026-11-29T00:00:00.000Z', 1000);
    expect(repository.recordMetadata).toHaveBeenCalledOnce();
    expect(repository.clearExpiredMetadata).toHaveBeenCalledWith('2026-11-19T00:00:00.000Z');
  });

  it('still clears expired metadata when the YouTube Data API is unavailable (#2203)', async () => {
    const repository = fakeRepository(row());
    repository.staleStoredMetadata.mockResolvedValue(['abcdefghij0']);
    const failing = vi.fn(async () => { throw new Error('HTTP_403'); });
    expect(await service(repository, { fetchMetadata: failing }).refreshStoredMetadata()).toEqual({ metadataRefreshed: 0, metadataCleared: 0 });
    expect(await service(repository, { fetchMetadata: undefined }).refreshStoredMetadata()).toEqual({ metadataRefreshed: 0, metadataCleared: 0 });
    expect(repository.clearExpiredMetadata).toHaveBeenCalledTimes(2);
  });

  it('dates verifications 30 days ahead (#2202)', async () => {
    const { youtubeChannelVerificationExpiresAt, youtubeChannelVerifiedSince } = await import('@videoq/domain/public-course');
    expect(youtubeChannelVerifiedSince(new Date('2026-12-31T00:00:00Z'))).toBe('2026-12-01T00:00:00.000Z');
    expect(youtubeChannelVerificationExpiresAt('2026-12-01T00:00:00.000Z')).toBe('2026-12-31T00:00:00.000Z');
  });

  it('limits how many courses one owner may publish (#2181)', async () => {
    const repository = fakeRepository(row());
    repository.publishedCoursesOf.mockResolvedValue([3]);
    expect(await service(repository, { perOwnerLimit: 1 }).publish('owner', 7, 'intro-ai')).toEqual({ kind: 'ineligible', failures: [{ code: 'OWNER_LIMIT' }] });
    // Re-publishing the same course does not count against the limit.
    repository.publishedCoursesOf.mockResolvedValue([7]);
    expect((await service(repository, { perOwnerLimit: 1 }).publish('owner', 7, 'intro-ai')).kind).toBe('published');
  });

  it('keeps old metadata when the YouTube Data API fails', async () => {
    const repository = fakeRepository(row());
    const fetchMetadata = vi.fn(async () => { throw new Error('HTTP_403'); });
    expect((await service(repository, { fetchMetadata }).publish('owner', 7, 'intro-ai')).kind).toBe('published');
    expect(repository.recordMetadata).not.toHaveBeenCalled();
  });
});

describe('YouTube publication metadata', () => {
  it('reads channel, privacy and embeddable, and marks absent videos missing', async () => {
    const fetcher = vi.fn(async (url: URL) => {
      expect(url.searchParams.get('part')).toBe('snippet,status');
      expect(url.searchParams.get('fields')).toContain('status/madeForKids');
      return new Response(JSON.stringify({ kind: 'youtube#videoListResponse', items: [
        { id: 'abcdefghijk', snippet: { channelId: 'UCowner' }, status: { privacyStatus: 'public', embeddable: false, madeForKids: true } },
        { id: 'abcdefghijl', snippet: { channelId: 'UCowner' }, status: { privacyStatus: 'public', embeddable: true } },
      ] }), { status: 200 });
    });
    expect(await fetchYoutubePublicationMetadata(['abcdefghijk', 'abcdefghijl', 'missing0001'], 'key', fetcher as typeof fetch)).toEqual([
      { youtubeVideoId: 'abcdefghijk', missing: false, channelId: 'UCowner', embeddable: false, privacyStatus: 'public', madeForKids: true },
      { youtubeVideoId: 'abcdefghijl', missing: false, channelId: 'UCowner', embeddable: true, privacyStatus: 'public', madeForKids: null },
      { youtubeVideoId: 'missing0001', missing: true, channelId: null, embeddable: null, privacyStatus: null, madeForKids: null },
    ]);
  });

  it('rejects malformed responses and provider errors with stable codes', async () => {
    await expect(fetchYoutubePublicationMetadata(['abcdefghijk'], 'key', (async () => new Response('{}', { status: 200 })))).rejects.toThrow('INVALID_METADATA');
    await expect(fetchYoutubePublicationMetadata(['abcdefghijk'], 'key', (async () => new Response('', { status: 403 })))).rejects.toThrow('HTTP_403');
    await expect(fetchYoutubePublicationMetadata(['../bad'], 'key')).rejects.toThrow('INVALID_ID');
  });
});

describe('channel opt-out input', () => {
  it('accepts channel IDs and /channel/ URLs only', async () => {
    const { parseChannelId } = await import('../src/features/public-courses/moderation-service');
    const id = 'UC' + 'a'.repeat(22);
    expect(parseChannelId(id)).toBe(id);
    expect(parseChannelId(`https://www.youtube.com/channel/${id}/`)).toBe(id);
    expect(parseChannelId(`https://youtube.com/channel/${id}`)).toBe(id);
    expect(parseChannelId('@handle')).toBeNull();
    expect(parseChannelId(`https://evil.example/channel/${id}`)).toBeNull();
    expect(parseChannelId('UCshort')).toBeNull();
  });
});

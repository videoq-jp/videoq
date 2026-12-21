import { expect } from 'vitest';
import type { PublicCourseRepository } from '../../src/persistence/contracts/public-course-repository';

export type Execute = (sql: string, args?: unknown[]) => Promise<void>;

/** Users owner/other, course 1 (owner, two YouTube videos), course 2 (owner, empty), course 3 (other). */
export async function seedPublicCourses(execute: Execute) {
  await execute(`INSERT INTO video_courses(id,user_id,name,description,created_at,updated_at,display_order) VALUES
    (1,'owner','Course','Desc','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z',0),
    (2,'owner','Empty','Desc','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z',1),
    (3,'other','Other','Desc','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z',0)`);
  await execute(`INSERT INTO video_course_members(course_id,video_id,added_at,"order") VALUES (1,10,'2026-12-01T00:00:00Z',0),(1,11,'2026-12-01T00:00:00Z',1)`);
}

export async function publicCourseContract(repository: PublicCourseRepository) {
  expect(await repository.facts(1, 'other')).toBeNull();
  const initial = await repository.facts(1, 'owner');
  expect(initial).toMatchObject({ ownerId: 'owner', description: 'Desc', publisherAllowed: false, current: null, optedOutChannels: [] });
  expect(initial!.videos.map(video => [video.videoId, video.youtubeEmbeddable, video.youtubePrivacyStatus])).toEqual([[10, null, null], [11, null, null]]);

  // Metadata is unchecked until recorded, then fresh.
  expect((await repository.staleMetadata(1, '2026-12-10T00:00:00.000Z')).sort()).toEqual(['abcdefghij0', 'abcdefghij1']);
  await repository.recordMetadata([
    { youtubeVideoId: 'abcdefghij0', missing: false, channelId: 'UCowner', embeddable: true, privacyStatus: 'public', madeForKids: true },
    { youtubeVideoId: 'abcdefghij1', missing: true, channelId: null, embeddable: null, privacyStatus: null, madeForKids: null },
  ], '2026-12-15T00:00:00.000Z');
  expect(await repository.staleMetadata(1, '2026-12-10T00:00:00.000Z')).toEqual([]);
  // A fresh check without the Made for Kids flag (imports before #2204) is fetched again.
  await repository.recordMetadata([{ youtubeVideoId: 'abcdefghij0', missing: false, channelId: 'UCowner', embeddable: true, privacyStatus: 'public', madeForKids: null }], '2026-12-15T00:00:00.000Z');
  expect(await repository.staleMetadata(1, '2026-12-10T00:00:00.000Z')).toEqual(['abcdefghij0']);
  await repository.recordMetadata([{ youtubeVideoId: 'abcdefghij0', missing: false, channelId: 'UCowner', embeddable: true, privacyStatus: 'public', madeForKids: true }], '2026-12-15T00:00:00.000Z');
  expect(await repository.staleMetadata(1, '2026-12-10T00:00:00.000Z')).toEqual([]);
  // Stored metadata across all videos: stale after the refresh age, cleared after retention (#2203).
  expect(await repository.staleStoredMetadata('2026-12-10T00:00:00.000Z', 10)).toEqual([]);
  expect((await repository.staleStoredMetadata('2026-12-20T00:00:00.000Z', 10)).sort()).toEqual(['abcdefghij0', 'abcdefghij1']);
  expect(await repository.staleStoredMetadata('2026-12-20T00:00:00.000Z', 1)).toHaveLength(1);
  expect(await repository.clearExpiredMetadata('2026-12-10T00:00:00.000Z')).toBe(0);
  const checked = await repository.facts(1, 'owner');
  expect(checked!.videos.map(video => [video.youtubeChannelId, video.youtubeEmbeddable, video.youtubePrivacyStatus, video.youtubeMissing, video.youtubeMadeForKids]))
    .toEqual([['UCowner', true, 'public', false, true], [null, null, 'missing', true, null]]);
  expect((await repository.videoFacts('owner', [10])).videos[0]!.youtubeMadeForKids).toBe(true);
  expect((await repository.videoFacts('owner', [10, 11, 99])).videos).toHaveLength(2);
  expect((await repository.videoFacts('other', [10])).videos).toHaveLength(0);

  // Allowlist.
  expect(await repository.setPublisher('owner', true)).toBe(true);
  expect(await repository.isPublisher('owner')).toBe(true);
  expect(await repository.setPublisher('nobody', true)).toBe(false);
  expect((await repository.facts(1, 'owner'))!.publisherAllowed).toBe(true);

  // Opt-outs show up for the course's channels.
  await repository.recordMetadata([{ youtubeVideoId: 'abcdefghij0', missing: false, channelId: 'UCowner', embeddable: true, privacyStatus: 'public', madeForKids: true }], '2026-12-15T00:00:00.000Z');

  // Publishing, slug uniqueness (case-insensitive) and owner scoping.
  expect(await repository.publish({ courseId: 1, ownerId: 'other', slug: 'intro', tier: 'third_party', indexable: false })).toBe('not_found');
  expect(await repository.publish({ courseId: 1, ownerId: 'owner', slug: 'intro', tier: 'third_party', indexable: true })).toBe('published');
  expect(await repository.publish({ courseId: 2, ownerId: 'owner', slug: 'INTRO', tier: 'third_party', indexable: false })).toBe('slug_taken');
  const published = (await repository.facts(1, 'owner'))!.current!;
  expect(published).toMatchObject({ slug: 'intro', status: 'published', tier: 'third_party', indexable: true, statusReason: '' });
  expect(await repository.publishedCourses(0, 10)).toEqual([{ courseId: 1, ownerId: 'owner' }]);
  expect(await repository.indexable(10)).toEqual([{ slug: 'intro', lastModified: expect.any(String) }]);
  expect(await repository.resolvePublished('INTRO')).toEqual({ courseId: 1, ownerId: 'owner', dailyAnswerCap: null });
  expect(await repository.answerCap(1)).toBeNull();
  expect(await repository.answerCap(2)).toBeUndefined();

  await repository.updateDerived(1, 'owner_verified', false);
  expect((await repository.facts(1, null))!.current).toMatchObject({ tier: 'owner_verified', indexable: false });

  // Unpublish keeps the slug reserved and clears indexing; republishing restores it.
  expect(await repository.unpublish(1, 'other', 'OWNER')).toBe(false);
  expect(await repository.unpublish(1, null, 'NOT_PUBLIC_ON_YOUTUBE')).toBe(true);
  expect((await repository.facts(1, 'owner'))!.current).toMatchObject({ status: 'owner_unpublished', indexable: false, statusReason: 'NOT_PUBLIC_ON_YOUTUBE' });
  expect(await repository.publishedCourses(0, 10)).toEqual([]);
  expect(await repository.indexable(10)).toEqual([]);
  expect(await repository.resolvePublished('intro')).toBeNull();
  expect(await repository.publish({ courseId: 2, ownerId: 'owner', slug: 'intro', tier: 'third_party', indexable: false })).toBe('slug_taken');
  expect(await repository.publish({ courseId: 1, ownerId: 'owner', slug: 'intro-2', tier: 'third_party', indexable: false })).toBe('published');
  expect((await repository.facts(1, 'owner'))!.current).toMatchObject({ slug: 'intro-2', status: 'published' });

  // Verified channels (#2176).
  const longAgo = '2000-01-01T00:00:00.000Z';
  const farFuture = '2999-01-01T00:00:00.000Z';
  expect(await repository.verifiedChannels('owner', longAgo)).toEqual([]);
  await repository.addVerifiedChannels('owner', ['UCowner', 'UCsecond']);
  await repository.addVerifiedChannels('owner', ['UCowner']);
  expect((await repository.verifiedChannels('owner', longAgo)).map(channel => channel.channelId).sort()).toEqual(['UCowner', 'UCsecond']);
  // Verifications older than the cutoff no longer count, and the daily purge deletes them (#2202).
  expect(await repository.verifiedChannels('owner', farFuture)).toEqual([]);
  expect(await repository.deleteExpiredVerifications(longAgo)).toEqual([]);
  expect(await repository.removeVerifiedChannel('owner', 'UCsecond')).toBe(true);
  expect(await repository.removeVerifiedChannel('other', 'UCowner')).toBe(false);
  expect(await repository.publishedCoursesOf('owner')).toEqual([1]);
  expect(await repository.publishedCoursesOf('other')).toEqual([]);
  expect(await repository.deleteExpiredVerifications(farFuture)).toEqual(['owner']);
  expect(await repository.verifiedChannels('owner', longAgo)).toEqual([]);

  // Clearing expired metadata removes the stored YouTube facts (#2203).
  expect(await repository.clearExpiredMetadata(farFuture)).toBe(2);
  expect((await repository.facts(1, 'owner'))!.videos.map(video => [video.youtubeChannelId, video.youtubeEmbeddable, video.youtubePrivacyStatus]))
    .toEqual([[null, null, null], [null, null, null]]);
  expect(await repository.staleStoredMetadata(farFuture, 10)).toEqual([]);

  expect(await repository.setPublisher('owner', false)).toBe(true);
  expect(await repository.isPublisher('owner')).toBe(false);
}

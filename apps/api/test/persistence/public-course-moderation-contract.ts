import { expect } from 'vitest';
import type { PublicCourseModerationRepository } from '../../src/persistence/contracts/public-course-moderation';
import type { PublicCourseRepository } from '../../src/persistence/contracts/public-course-repository';
import { createPublicCourseModerationService } from '../../src/features/public-courses/moderation-service';

const CHANNEL = 'UC' + 'a'.repeat(22);

/** Course 1 (slug intro, published) has video 10 from CHANNEL. */
export async function moderationContract(moderation: PublicCourseModerationRepository, courses: PublicCourseRepository) {
  const service = createPublicCourseModerationService({ moderation, courses });

  expect(await service.report({ slug: 'missing', kind: 'other', details: 'details here', reporterEmail: 'a@example.test', rightsHolder: false })).toEqual({ notFound: true });
  const created = await service.report({ slug: 'INTRO', kind: 'copyright', details: '  My video was copied.  ', reporterEmail: 'owner@example.test', rightsHolder: true });
  expect(created).toHaveProperty('id');
  const id = (created as { id: number }).id;
  expect(await moderation.reports({ status: 'unresolved', limit: 10 })).toEqual([expect.objectContaining({
    id, courseId: 1, slug: 'intro', kind: 'copyright', details: 'My video was copied.', rightsHolder: true, status: 'open', courseStatus: 'published', inquirySentAt: null,
  })]);

  // Suspend, ask the creator, then keep: the suspension this notice made is lifted.
  await service.act(id, 'suspend', '');
  expect((await moderation.report(id))!.courseStatus).toBe('suspended');
  expect(await courses.resolvePublished('intro')).toBeNull();
  const asked = await service.act(id, 'inquiry_sent', 'emailed the creator');
  expect(asked).toMatchObject({ report: { status: 'inquiry_sent', resolutionNote: 'emailed the creator' } });
  expect((asked as { report: { inquirySentAt: string | null } }).report.inquirySentAt).not.toBeNull();
  await service.act(id, 'keep', 'no infringement');
  expect(await moderation.report(id)).toMatchObject({ status: 'kept', courseStatus: 'published' });
  expect((await moderation.report(id))!.resolvedAt).not.toBeNull();
  expect(await moderation.reports({ status: 'unresolved', limit: 10 })).toEqual([]);
  expect(await moderation.reports({ status: 'all', limit: 10 })).toHaveLength(1);

  // A second notice is removed: the course stays suspended and the owner cannot republish it.
  const second = (await service.report({ slug: 'intro', kind: 'privacy', details: 'Shows my address.', reporterEmail: 'b@example.test', rightsHolder: false }) as { id: number }).id;
  await service.act(second, 'remove', '');
  expect(await moderation.report(second)).toMatchObject({ status: 'removed', courseStatus: 'suspended' });
  expect(await courses.publish({ courseId: 1, ownerId: 'owner', slug: 'intro', tier: 'third_party', indexable: false })).toBe('suspended');
  // Resolving another notice never lifts this suspension.
  expect(await moderation.restoreCourse(1, `REPORT:${id}`)).toBe(false);
  expect(await moderation.restoreCourse(1, `REPORT:${second}`)).toBe(true);
  expect(await service.act(999999, 'keep', '')).toEqual({ notFound: true });

  // Channel opt-outs take effect only once verified.
  expect(await service.requestOptOut({ channel: '@handle', contactEmail: 'c@example.test', note: '' })).toEqual({ invalidChannel: true });
  expect(await service.requestOptOut({ channel: `https://www.youtube.com/channel/${CHANNEL}`, contactEmail: 'c@example.test', note: ' please ' })).toEqual({ channelId: CHANNEL });
  expect(await moderation.optOuts(10)).toEqual([expect.objectContaining({ channelId: CHANNEL, verified: false, contactEmail: 'c@example.test', note: 'please' })]);
  expect((await courses.facts(1, null))!.optedOutChannels).toEqual([]);
  expect(await service.verifyOptOut(CHANNEL, true)).toEqual({ unpublished: 1 });
  expect((await courses.facts(1, null))!.optedOutChannels).toEqual([CHANNEL]);
  expect((await courses.facts(1, null))!.current).toMatchObject({ status: 'owner_unpublished', statusReason: 'CHANNEL_OPTED_OUT' });
  expect(await service.verifyOptOut(CHANNEL, false)).toEqual({ unpublished: 0 });
  expect(await service.verifyOptOut('UC' + 'b'.repeat(22), true)).toEqual({ notFound: true });
}

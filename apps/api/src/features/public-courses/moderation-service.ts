import { normalizePublicCourseSlug } from '@videoq/domain/public-course';
import type { PublicCourseModerationRepository, PublicCourseReportKind } from '../../persistence/contracts/public-course-moderation';
import type { PublicCourseRepository } from '../../persistence/contracts/public-course-repository';

export type ReportAction = 'suspend' | 'inquiry_sent' | 'remove' | 'keep' | 'reject';

/** A YouTube channel ID, from the ID itself or a /channel/ URL. Handles (@name) need the Data API, so they are refused. */
export function parseChannelId(raw: string): string | null {
  const text = raw.trim();
  const direct = /^UC[A-Za-z0-9_-]{22}$/;
  if (direct.test(text)) return text;
  try {
    const url = new URL(text);
    if (!['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname)) return null;
    const match = url.pathname.match(/^\/channel\/(UC[A-Za-z0-9_-]{22})\/?$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Identifies the suspension a notice made, so resolving it never lifts another suspension. */
export const reportReason = (id: number) => `REPORT:${id}`;

export function createPublicCourseModerationService(deps: { moderation: PublicCourseModerationRepository; courses: PublicCourseRepository }) {
  const { moderation, courses } = deps;

  async function report(input: { slug: string; kind: PublicCourseReportKind; details: string; reporterEmail: string; rightsHolder: boolean }) {
    const normalized = normalizePublicCourseSlug(input.slug);
    if ('error' in normalized) return { notFound: true } as const;
    const course = await courses.resolvePublished(normalized.slug);
    if (!course) return { notFound: true } as const;
    const id = await moderation.createReport({ ...input, slug: normalized.slug, courseId: course.courseId, details: input.details.trim() });
    return { id };
  }

  async function requestOptOut(input: { channel: string; contactEmail: string; note: string }) {
    const channelId = parseChannelId(input.channel);
    if (!channelId) return { invalidChannel: true } as const;
    await moderation.requestOptOut({ channelId, contactEmail: input.contactEmail, note: input.note.trim() });
    return { channelId };
  }

  /**
   * Operator steps for a notice. `inquiry_sent` starts the seven-day period of the Act on
   * Countermeasures art. 3(2)(ii): the operator asks the course owner (by email, outside this
   * system) whether they agree to removal. `remove` keeps the course hidden; `keep` and `reject`
   * lift only the suspension this notice made.
   */
  async function act(id: number, action: ReportAction, note: string) {
    const current = await moderation.report(id);
    if (!current) return { notFound: true } as const;
    const courseId = current.courseId;
    if ((action === 'suspend' || action === 'remove') && courseId !== null) await moderation.suspendCourse(courseId, reportReason(id));
    if (action === 'inquiry_sent') await moderation.setReportStatus(id, 'inquiry_sent', note);
    if (action === 'remove') await moderation.setReportStatus(id, 'removed', note);
    if (action === 'keep' || action === 'reject') {
      await moderation.setReportStatus(id, action === 'keep' ? 'kept' : 'rejected', note);
      if (courseId !== null) await moderation.restoreCourse(courseId, reportReason(id));
    }
    return { report: (await moderation.report(id))! };
  }

  /** A verified opt-out removes the channel's videos from public courses right away. */
  async function verifyOptOut(channelId: string, verified: boolean) {
    if (!await moderation.setOptOutVerified(channelId, verified)) return { notFound: true } as const;
    let unpublished = 0;
    if (verified) {
      for (const courseId of await moderation.coursesWithChannel(channelId)) {
        if (await courses.unpublish(courseId, null, 'CHANNEL_OPTED_OUT')) unpublished += 1;
      }
    }
    return { unpublished };
  }

  const reports = (input: Parameters<PublicCourseModerationRepository["reports"]>[0]) => moderation.reports(input);
  const optOuts = (limit: number) => moderation.optOuts(limit);
  return { report, requestOptOut, act, verifyOptOut, reports, optOuts };
}

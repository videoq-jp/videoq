export type PublicCourseReportKind = 'copyright' | 'privacy' | 'other';
export type PublicCourseReportStatus = 'open' | 'inquiry_sent' | 'removed' | 'kept' | 'rejected';

export type PublicCourseReport = {
  id: number;
  courseId: number | null;
  slug: string;
  courseStatus: string | null;
  kind: PublicCourseReportKind;
  details: string;
  reporterEmail: string;
  rightsHolder: boolean;
  status: PublicCourseReportStatus;
  createdAt: string;
  inquirySentAt: string | null;
  resolvedAt: string | null;
  resolutionNote: string;
};

export type ChannelOptOut = {
  channelId: string;
  requestedAt: string;
  verified: boolean;
  verifiedAt: string | null;
  contactEmail: string;
  note: string;
};

/** Notices about public courses and channel opt-outs (#2179). */
export interface PublicCourseModerationRepository {
  createReport(input: { courseId: number; slug: string; kind: PublicCourseReportKind; details: string; reporterEmail: string; rightsHolder: boolean }): Promise<number>;
  reports(input: { status: 'unresolved' | 'all'; limit: number }): Promise<PublicCourseReport[]>;
  report(id: number): Promise<PublicCourseReport | null>;
  /** Record a step; resolved statuses set `resolved_at`, `inquiry_sent` sets `inquiry_sent_at` once. */
  setReportStatus(id: number, status: PublicCourseReportStatus, note: string): Promise<boolean>;
  /** Hide a course while a notice is handled; it stays reserved and cannot be republished by the owner. */
  suspendCourse(courseId: number, reason: string): Promise<boolean>;
  /**
   * Lift a suspension made for `reason` back to `published`; a suspension for another reason stays.
   * The daily re-check unpublishes the course if it no longer qualifies.
   */
  restoreCourse(courseId: number, reason: string): Promise<boolean>;
  requestOptOut(input: { channelId: string; contactEmail: string; note: string }): Promise<void>;
  optOuts(limit: number): Promise<ChannelOptOut[]>;
  setOptOutVerified(channelId: string, verified: boolean): Promise<boolean>;
  /** Published courses containing a channel's videos, to unpublish them when an opt-out is verified. */
  coursesWithChannel(channelId: string): Promise<number[]>;
}

export type PublicCourseMetrics = {
  courses: { published: number; ownerUnpublished: number; suspended: number; ownerVerified: number; thirdParty: number; indexable: number };
  publishers: number;
  /** Public-course answers from the anonymous cost ledger (quota_source = 'public'). */
  answers: { started: number; completed: number };
  /** YouTube imports recorded under operator funding, by allowance. */
  imports: { plan: number; public: number };
  reports: { unresolved: number; received: number };
  optOuts: { verified: number; pending: number };
};

/** Numbers watched at each rollout stage (#2181); `since` bounds the time-based counts. */
export interface PublicCourseMetricsRepository {
  metrics(since: string): Promise<PublicCourseMetrics>;
}

/** "always" runs the full obsolete-vector check; the default runs it only after a sweep completed index work. */
export type SceneMaintenanceOptions = { reconcileObsolete?: "always" | "afterChanges" };
export interface MaintenanceDependencies {
  readonly paused: boolean;
  recoverTasks(): Promise<unknown>;
  maintainScenes(options?: SceneMaintenanceOptions): Promise<unknown>;
  maintainVisuals(): Promise<unknown>;
  reconcileUploads(): Promise<unknown>;
  failInvitations(now: Date, graceMs: number): Promise<unknown>;
  observePolicy?(now: Date): Promise<unknown>;
  health(): Promise<{ pending: number; dead: number; oldestPendingSeconds: number | null }>;
  pruneHistory(): Promise<unknown>;
  pruneIdempotency(): Promise<unknown>;
  pruneConversations(): Promise<unknown>;
  pruneCredentials(): Promise<unknown>;
  pruneAudit(now: Date): Promise<unknown>;
  refreshYoutubeDescriptions(now: Date): Promise<unknown>;
  /** Unpublish public courses that stopped qualifying (#2175); absent where the feature does not exist. */
  recheckPublicCourses?(now: Date): Promise<unknown>;
  refresh(progressed: boolean): Promise<unknown>;
  report(event: string, results: Record<string, unknown>, failed: boolean): void;
}

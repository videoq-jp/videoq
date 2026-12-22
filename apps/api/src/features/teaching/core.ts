import type { TeachingTicket } from '../../application/teaching';

export interface TeachingDependencies {
  randomTicket(): string;
  digest(ticket: string): Promise<string>;
  validateTicket(input: unknown): TeachingTicket;
  saveTicket(id: string, input: TeachingTicket, ttlSeconds: number): Promise<void>;
  loadTicket(id: string): Promise<unknown>;
  connectionUrl(ticket: string): string;
  /** First VideoQ user to open a ticket owns it; any other user is refused (throws). Idempotent for the owner. */
  claimTicket(id: string, userId: string): Promise<void>;
  verifyAuthority(input: TeachingTicket): Promise<void>;
  connect(id: string, ownerUserId: string, input: TeachingTicket, selectedCourseId?: number): Promise<{ returnUrl: string; courseId: number }>;
}

/** External authority is rechecked before persistence atomically consumes the ticket. */
export function createTeachingService(deps: TeachingDependencies) {
  async function readTeachingTicket(ticket: string) {
    return deps.validateTicket(await deps.loadTicket(await deps.digest(ticket)));
  }
  return {
    async issueTeachingTicket(input: TeachingTicket) {
      const ticket = deps.randomTicket();
      await deps.saveTicket(await deps.digest(ticket), deps.validateTicket(input), 600);
      return { url: deps.connectionUrl(ticket) };
    },
    readTeachingTicket,
    /** Review as a signed-in user: binds the ticket to that user so a leaked URL cannot be used by someone else. */
    async reviewTeachingTicket(ticket: string, userId: string) {
      const authority = await readTeachingTicket(ticket);
      await deps.claimTicket(await deps.digest(ticket), userId);
      return authority;
    },
    async connectTeachingCourse(ticket: string, ownerUserId: string, selectedCourseId?: number) {
      const authority = await readTeachingTicket(ticket);
      await deps.claimTicket(await deps.digest(ticket), ownerUserId);
      await deps.verifyAuthority(authority);
      return deps.connect(await deps.digest(ticket), ownerUserId, authority, selectedCourseId);
    },
  };
}

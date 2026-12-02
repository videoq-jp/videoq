import type { SharedInteractionScope } from './shared-interaction-admission';

export type AccessLifetime = object;
export type AccessAttempt = { token: string; snapshot: string; expired: boolean; lifetime: AccessLifetime };
export type AccessResponse = { view: string; request: string } & (
  | { ok: true; slug: string; courseId: number; subject: string | null; expiresAt: string | null }
  | { ok: false; status: number }
);
export function currentAccessAttempt(lifetime: AccessLifetime, attempt: AccessAttempt | null, admitted: boolean) {
  return admitted && !!attempt && attempt.lifetime === lifetime && !attempt.expired;
}
/** Final consumer decision. Transport cancellation is deliberately not an input. */
export function sharedAccessDecision(scope: SharedInteractionScope & { snapshot: string }, base: string,
  lifetime: AccessLifetime, attempt: AccessAttempt | null, admitted: boolean, response: AccessResponse | undefined,
  expired: boolean, blocked: boolean) {
  const belongs = currentAccessAttempt(lifetime, attempt, admitted) && attempt!.snapshot === scope.snapshot &&
    response?.view === base && response.request === attempt!.token;
  const matches = !!response?.ok && response.slug === scope.slug && response.courseId === scope.courseId && response.subject === scope.subject;
  return { belongs, matches, accepted: belongs && matches && !expired && !blocked };
}

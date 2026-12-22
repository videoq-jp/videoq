import { authClient } from '@/lib/auth-client';

/**
 * Better Auth cookie session — source of truth for "signed in".
 * App profile fields come from the `account.me` tRPC query.
 */
export function useAuthSession() {
  const session = authClient.useSession();
  const expiresAt = session.data?.session?.expiresAt;
  const expires = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(String(expiresAt));
  // Better Auth retains stale data on non-401 errors. Our server also uses 403
  // for suspended accounts; that response must hide the old signed-in state.
  // The server rejects expired sessions too. A cached expired identity must not
  // redirect the login page back into a server-guarded page indefinitely.
  if (session.error?.status === 401 || session.error?.status === 403 || (session.data && !(expires > Date.now()))) {
    return { ...session, data: null };
  }
  return session;
}

import { useQuery } from '@tanstack/react-query';
import { useI18nLocation } from '@/lib/i18n';
import type { User } from '@/lib/api';
import { useAuthSession } from '@/lib/authSession';
import { isPublicAuthPath } from '@/lib/authConfig';
import { trpc } from '@/lib/trpc';

/**
 * Who is using the app. `unavailable` means the session exists but the profile
 * could not be read; callers must not treat it as signed out or as "not found".
 */
export type AuthState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; user: User }
  | { status: 'unavailable'; error: unknown; retry: () => void };

/** Reads the app profile; AuthProvider owns session revalidation and navigation. */
export function useAuth(): AuthState {
  const { pathname } = useI18nLocation();
  const session = useAuthSession();

  const authRequired = !isPublicAuthPath(pathname);
  const hasSession = Boolean(session.data?.user);

  const authQuery = useQuery(trpc.account.me.queryOptions(undefined, {
    enabled: authRequired && !session.isPending && hasSession,
    retry: false,
    staleTime: 60_000,
  }));

  if (!authRequired) return { status: 'anonymous' };
  if (session.isPending) return { status: 'loading' };
  if (!hasSession) {
    // 401/403 mean signed out; any other session failure is an outage, not a logout.
    const { error } = session;
    if (error && error.status !== 401 && error.status !== 403) {
      return { status: 'unavailable', error, retry: () => void session.refetch() };
    }
    return { status: 'anonymous' };
  }
  if (authQuery.data) return { status: 'authenticated', user: authQuery.data };
  if (authQuery.isError) return { status: 'unavailable', error: authQuery.error, retry: () => void authQuery.refetch() };
  return { status: 'loading' };
}

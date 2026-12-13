import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('@/lib/authSession');
const { sessionState } = vi.hoisted(() => {
  const data: { user: { id: string }; session: { expiresAt: Date | string | undefined } } = {
    user: { id: 'current-user' }, session: { expiresAt: new Date('2099-01-01') },
  };
  return { sessionState: {
    data,
    isPending: false,
    isRefetching: false,
    refetch: vi.fn(),
    error: null as { status: number; message: string } | null,
  } };
});
vi.mock('@/lib/auth-client', () => ({
  authClient: { useSession: () => sessionState },
}));

import { useAuthSession } from '@/lib/authSession';

describe('useAuthSession', () => {
  beforeEach(() => {
    sessionState.error = null;
    sessionState.data.session.expiresAt = new Date('2099-01-01');
  });

  it.each([new Date('2000-01-01'), '2000-01-01', 'invalid', undefined])('hides an expired or invalid cached session: %s', expiresAt => {
    sessionState.data.session.expiresAt = expiresAt;
    expect(useAuthSession().data).toBeNull();
  });

  it.each([401, 403])('hides cached user data after session endpoint rejection: %s', (status) => {
    sessionState.error = { status, message: 'Session rejected' };
    const session = useAuthSession();
    expect(session.data).toBeNull();
    expect(session.error).toEqual({ status, message: 'Session rejected' });
    expect(session.refetch).toBe(sessionState.refetch);
  });

  it('retains the previous session on a transient server error', () => {
    sessionState.error = { status: 503, message: 'Temporarily unavailable' };
    expect(useAuthSession().data?.user.id).toBe('current-user');
  });

  it('returns the session again after a successful revalidation', () => {
    sessionState.error = { status: 403, message: 'User is inactive' };
    expect(useAuthSession().data).toBeNull();
    sessionState.error = null;
    expect(useAuthSession().data?.user.id).toBe('current-user');
  });
});

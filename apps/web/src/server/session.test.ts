import { describe, expect, it, vi } from 'vitest';
import api from '../../scripts/fixtures/rsc-api.mjs';
import { createRequestScope, withRequestScope } from './request-scope.server';
import { applicationSession } from './session.server';
import { dashboardData } from './dashboard.server';

function scope(path: string, identity = 'member') {
  const fetchApi = vi.fn((request: Request) => api.fetch(request));
  const context = createRequestScope(new Request(`https://web.example.test${path}`, { headers: { Cookie: `better-auth.session_token=${identity}` } }), {
    apiOrigin: 'https://api.example.test', fetchApi, release: 'test', environment: 'test',
  });
  return { context, fetchApi };
}

describe('application session root loader', () => {
  it('returns only identity, expiry, snapshot and localized labels, sharing the dashboard session', async () => {
    const { context, fetchApi } = scope('/en/');
    const data = await withRequestScope(context, async () => {
      const result = await applicationSession(); await dashboardData(); return result;
    });
    expect(data).toEqual({ subject: 'member', expiresAt: '2099-01-01T00:00:00Z', snapshot: context.requestId,
      login: '/en/login', checkingLabel: 'Loading', failureLabel: expect.any(String), retryLabel: 'Reload' });
    expect(fetchApi.mock.calls.filter(([r]) => new URL(r.url).pathname === '/api/auth/get-session')).toHaveLength(1);
  });

  it.each(['/login', '/en/share/public', '/unknown/path'])('does not make public content depend on the auth API: %s', async path => {
    const { context, fetchApi } = scope(path, 'unavailable');
    const data = await withRequestScope(context, applicationSession);
    expect(data.subject).toBeNull(); expect(fetchApi).not.toHaveBeenCalled();
  });

  it('forces a document redirect for an expired private page, including the Flight directory convention', async () => {
    const { context } = scope('/en/videos/_.rsc?view=recent', 'expired');
    try { await withRequestScope(context, applicationSession); throw new Error('Expected redirect'); }
    catch (error) {
      expect(error).toBeInstanceOf(Response);
      expect((error as Response).headers.get('Location')).toBe('/en/login?next=%2Fen%2Fvideos%3Fview%3Drecent');
      expect((error as Response).headers.get('X-Remix-Reload-Document')).toBe('true');
    }
  });

  it('fails closed without leaking upstream errors', async () => {
    const { context } = scope('/videos', 'unavailable');
    await expect(withRequestScope(context, applicationSession)).rejects.toMatchObject({ status: 503 });
  });
});

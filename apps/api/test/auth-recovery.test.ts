import { beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { createAuthWithPersistence } from '../src/lib/auth';
import type { Bindings } from '../src/types/bindings';
import { sendMail } from '../src/lib/mail';
vi.mock('../src/lib/mail', () => ({ sendMail: vi.fn().mockResolvedValue(undefined) }));
const BASE = 'https://magic.example';
const env = { ENVIRONMENT: 'production', BETTER_AUTH_URL: BASE, FRONTEND_URL: BASE, CORS_ALLOW_ORIGIN: BASE,
  BETTER_AUTH_SECRET: 'magic-link-test-secret-012345678901234567890123' } as Bindings;
let data: Record<string, Record<string, unknown>[]>;
const auth = (onprem = false) => createAuthWithPersistence({ ...env, ...(onprem ? { DEPLOYMENT_EDITION: 'onprem' as const } : {}) }, {
  adapter: memoryAdapter(data), usernameExists: () => Promise.resolve(false),
}, 'browser');
const post = (provider: ReturnType<typeof auth>, path: string, body: object) => provider.handler(new Request(`${BASE}/api/auth${path}`, {
  method: 'POST', headers: { origin: BASE, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.10' }, body: JSON.stringify(body),
}));
const link = () => vi.mocked(sendMail).mock.calls.at(-1)![3].find(line => line.startsWith(`${BASE}/api/auth/`))!;
beforeEach(() => {
  vi.clearAllMocks();
  data = Object.fromEntries(['user', 'account', 'session', 'verification'].map(model => [model, []]));
});
async function issue(provider = auth(), email = 'owner@example.test') {
  expect((await post(provider, '/sign-in/magic-link', { email, callbackURL: `${BASE}/`, errorCallbackURL: `${BASE}/login` })).status).toBe(200);
  return link();
}
describe('passwordless authentication', () => {
  it('creates a verified account only after verification, stores a hash, and consumes the link once', async () => {
    const provider = auth();
    const url = await issue(provider);
    expect(data.user).toHaveLength(0);
    expect(JSON.stringify(data.verification)).not.toContain(new URL(url).searchParams.get('token'));
    expect((await provider.handler(new Request(url))).status).toBe(302);
    expect(data.user).toHaveLength(1);
    expect(data.user[0].emailVerified).toBe(true);
    expect(data.account).toHaveLength(0);
    expect(data.session).toHaveLength(1);
    const reused = await provider.handler(new Request(url));
    expect(reused.headers.get('location')).toContain('INVALID_TOKEN');
    expect(data.session).toHaveLength(1);
  });
  it('logs existing password accounts into the same user', async () => {
    data.user.push({ id: 'existing', email: 'owner@example.test', emailVerified: true, name: 'Owner', username: 'owner', banned: false });
    data.account.push({ id: 'old', userId: 'existing', providerId: 'credential', password: 'old-hash' });
    const provider = auth();
    const response = await provider.handler(new Request(await issue(provider)));
    expect(response.headers.get('set-cookie')).toContain('session_token');
    expect(data.user).toHaveLength(1);
    expect(data.session[0].userId).toBe('existing');
  });
  it.each([false, true])('uses the signup callback only after creating an account (existing: %s)', async existing => {
    if (existing) data.user.push({ id: 'existing', email: 'owner@example.test', emailVerified: true, name: 'Owner', username: 'owner', banned: false });
    const provider = auth();
    const next = `${BASE}/api/auth/oauth2/authorize?client_id=mcp&state=signed-state`;
    const signup = `${BASE}/signup/verified?next=${encodeURIComponent('/api/auth/oauth2/authorize?client_id=mcp&state=signed-state')}`;
    expect((await post(provider, '/sign-in/magic-link', {
      email: 'owner@example.test', callbackURL: next, newUserCallbackURL: signup,
    })).status).toBe(200);
    expect(data.user).toHaveLength(existing ? 1 : 0);
    const response = await provider.handler(new Request(link()));
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(existing ? next : signup);
    expect(data.user).toHaveLength(1);
  });
  it('rejects expired and forged links without creating sessions', async () => {
    const provider = auth();
    const url = await issue(provider);
    data.verification[0].expiresAt = new Date(0);
    expect((await provider.handler(new Request(url))).headers.get('location')).toContain('INVALID_TOKEN');
    expect((await provider.handler(new Request(`${BASE}/api/auth/magic-link/verify?token=forged&errorCallbackURL=${BASE}/login`))).headers.get('location')).toContain('INVALID_TOKEN');
    expect(data.session).toHaveLength(0);
  });
  it('does not expose magic links or public signup on premises', async () => {
    expect((await post(auth(true), '/sign-in/magic-link', { email: 'owner@example.test' })).status).toBe(404);
    expect((await post(auth(true), '/sign-up/email', { email: 'owner@example.test', password: 'password-for-test' })).status).toBe(404);
    expect(sendMail).not.toHaveBeenCalled();
  });
  it.each(['/sign-in/email', '/sign-in/username', '/sign-up/email', '/request-password-reset', '/reset-password', '/change-password', '/set-password', '/admin/set-user-password'])('disables %s', async path => {
    expect((await post(auth(), path, { email: 'owner@example.test', password: 'previous-password' })).status).toBe(404);
  });
  it('rejects untrusted callback origins', async () => {
    const response = await post(auth(), '/sign-in/magic-link', { email: 'owner@example.test', callbackURL: 'https://evil.example' });
    expect(response.status).toBe(403);
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe('on-premises password authentication without email', () => {
  it('signs in with the existing password and rejects incorrect passwords', async () => {
    const { hashPassword } = await import('better-auth/crypto');
    data.user.push({ id: 'operator', email: 'operator@example.test', emailVerified: true, name: 'Operator', username: 'operator', role: 'admin', banned: false });
    data.account.push({ id: 'credential', userId: 'operator', accountId: 'operator', providerId: 'credential', password: await hashPassword('onprem-password-123') });
    const provider = auth(true);
    expect((await post(provider, '/sign-in/username', { username: 'operator', password: 'onprem-password-123' })).status).toBe(200);
    expect((await post(provider, '/sign-in/username', { username: 'operator', password: 'incorrect' })).status).toBe(401);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('lets an administrator issue a single-use reset link without sending email', async () => {
    const { hashPassword } = await import('better-auth/crypto');
    data.user.push({ id: 'operator', email: 'operator@example.test', emailVerified: true, name: 'Operator', username: 'operator', banned: false });
    data.account.push({ id: 'credential', userId: 'operator', accountId: 'operator', providerId: 'credential', password: await hashPassword('original-password-123') });
    let issuedToken = '';
    const provider = createAuthWithPersistence({ ...env, DEPLOYMENT_EDITION: 'onprem' }, {
      adapter: memoryAdapter(data), usernameExists: () => Promise.resolve(false),
    }, 'browser', { passwordReset: ({ token }) => { issuedToken = token; return Promise.resolve(); } });
    expect((await post(provider, '/sign-in/username', { username: 'operator', password: 'original-password-123' })).status).toBe(200);
    await provider.api.requestPasswordReset({ body: { email: 'operator@example.test', redirectTo: `${BASE}/reset-password` } });
    expect(issuedToken).not.toBe('');
    expect(JSON.stringify(data.verification)).not.toContain(issuedToken);
    expect((await post(provider, '/reset-password', { token: issuedToken, newPassword: 'replacement-password-123' })).status).toBe(200);
    expect(data.session).toHaveLength(0);
    expect((await post(provider, '/reset-password', { token: issuedToken, newPassword: 'another-password-123' })).status).toBe(400);
    expect((await post(provider, '/sign-in/username', { username: 'operator', password: 'replacement-password-123' })).status).toBe(200);
    expect(sendMail).not.toHaveBeenCalled();
  });
});

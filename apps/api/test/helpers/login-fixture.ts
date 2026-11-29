import { createHash } from 'node:crypto';
import type { createAuthWithPersistence } from '../../src/lib/auth';

/** Authenticate persistence fixtures with the deployment’s native method. */
export async function loginFixture(auth: ReturnType<typeof createAuthWithPersistence>, email: string) {
  const context = await auth.$context;
  if (auth.options.emailAndPassword?.enabled) {
    const account = await context.internalAdapter.findUserByEmail(email, { includeAccounts: true });
    if (!account) throw new Error("Missing login fixture user");
    const password = crypto.randomUUID();
    const hashed = await context.password.hash(password);
    if (account.accounts.some(item => item.providerId === 'credential')) {
      await context.internalAdapter.updatePassword(account.user.id, hashed);
    } else {
      await context.internalAdapter.createAccount({ userId: account.user.id, accountId: account.user.id, providerId: 'credential', password: hashed });
    }
    return auth.api.signInEmail({ body: { email, password }, asResponse: true });
  }
  const token = crypto.randomUUID();
  await context.internalAdapter.createVerificationValue({
    identifier: `magic-link:${createHash('sha256').update(token).digest('base64url')}`,
    value: JSON.stringify({ type: 'magic-link', email }),
    expiresAt: new Date(Date.now() + 900_000),
  });
  return auth.api.magicLinkVerify({ query: { token }, headers: new Headers(), asResponse: true });
}

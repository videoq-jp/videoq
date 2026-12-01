import { redirectDocument } from 'react-router';
import { isPublicAuthPath } from '../lib/authConfig';
import { isKnownPath } from '../lib/seo';
import { documentPathname, unlocalizedPath } from './runtime';
import { requestScope } from './request-scope.server';
import { serverTranslations } from './translations.server';

/** Root loader runs on every navigation/revalidation; no account/API results leave it. */
export async function applicationSession() {
  const scope = requestScope();
  const path = unlocalizedPath(scope.request.url);
  const privatePage = isKnownPath(path) && (path === '/' || !isPublicAuthPath(path));
  const session = privatePage ? await scope.session() : null;
  const login = scope.locale === 'en' ? '/en/login' : '/login';
  if (privatePage && path !== '/' && !session) {
    const url = new URL(scope.request.url);
    throw redirectDocument(`${login}?next=${encodeURIComponent(documentPathname(url.href) + url.search)}`);
  }
  const t = await serverTranslations(scope.locale);
  return { subject: session?.user.id ?? null, expiresAt: session?.session.expiresAt ?? null,
    snapshot: scope.requestId, login, checkingLabel: t('common.messages.loading'),
    failureLabel: t('common.messages.connectionFailed'), retryLabel: t('settings.retry') };
}

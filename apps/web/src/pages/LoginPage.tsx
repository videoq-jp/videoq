import { AuthFormFooter } from '@/components/auth/AuthFormFooter';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link } from '@/lib/i18n';
import { useTranslation } from 'react-i18next';
import { useAuthForm } from '@/hooks/useAuthForm';
import { apiClient } from '@/lib/api';
import { AuthPageIntro } from '@/components/layout/AuthPageIntro';
import { FormField } from '@/components/auth/FormField';
import { ErrorMessage } from '@/components/auth/ErrorMessage';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { Button } from '@/components/ui/button';
import { UtilityLink } from '@/components/ui/utility-link';
import { oauthAuthorizeResumeUrl } from '@/lib/oauthResume';
import { getSafeNextPath } from '@/lib/authRedirect';

export default function LoginPage({ signup = false }: { signup?: boolean }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const next = oauthAuthorizeResumeUrl(params) || getSafeNextPath(params.get('next')) || (/^\/en(?:\/|$)/.test(window.location.pathname) ? '/en/' : '/');
  const [sent, setSent] = useState(false);
  const { formData, error, isLoading, handleChange, handleSubmit } = useAuthForm({
    initialData: { email: '' },
    onSubmit: async ({ email }) => {
      await apiClient.requestMagicLink({ email, callbackURL: next });
      setSent(true);
    },
  });
  return <>
    <AuthPageIntro badge={t(signup ? 'auth.signup.badge' : 'auth.login.badge')} title={t(signup ? 'auth.signup.title' : 'auth.login.title')} description={t('auth.magicLink.description')} />
    {(error || params.get('error')) && <ErrorMessage message={error || t('auth.magicLink.invalidLink')} />}
    {sent ? <div role="status" className="space-y-5">
      <p>{t('auth.magicLink.sent')}</p>
      <Button type="button" variant="text" onClick={() => setSent(false)}>{t('auth.magicLink.retry')}</Button>
    </div> : <>
      <div className="mb-6"><GoogleSignInButton callbackURL={next} /></div>
      <p className="mb-6 text-dns-14N-130 text-solid-gray-700">
        {t('auth.signup.legalBefore')}<UtilityLink asChild><Link href="/terms">{t('legal.terms.title')}</Link></UtilityLink>
        {t('auth.signup.legalAnd')}<UtilityLink asChild><Link href="/privacy">{t('legal.privacy.title')}</Link></UtilityLink>{t('auth.signup.legalAfter')}
      </p>
      <form onSubmit={handleSubmit} className="space-y-5">
        <FormField id="email" name="email" label={t('auth.fields.email.label')} type="email" value={formData.email} onChange={handleChange} required autoComplete="email" />
        <Button type="submit" variant="solid" size="lg" className="w-full" disabled={isLoading}>{t(isLoading ? 'auth.magicLink.submitting' : 'auth.magicLink.submit')}</Button>
      </form>
    </>}
    <div className="mt-8 text-center"><AuthFormFooter
      questionText={t(signup ? 'auth.signup.footerQuestion' : 'auth.login.footerQuestion')}
      linkText={t(signup ? 'auth.signup.footerLink' : 'auth.login.footerLink')}
      href={`${signup ? '/login' : '/signup'}?next=${encodeURIComponent(next)}`}
    /></div>
  </>;
}

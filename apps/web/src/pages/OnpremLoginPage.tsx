import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useI18nNavigate } from '@/lib/i18n';
import { useAuthSession } from '@/lib/authSession';
import { useAuthForm } from '@/hooks/useAuthForm';
import { apiClient } from '@/lib/api';
import { getSafeNextPath } from '@/lib/authRedirect';
import { oauthAuthorizeResumeUrl } from '@/lib/oauthResume';
import { AuthPageIntro } from '@/components/layout/AuthPageIntro';
import { FormField } from '@/components/auth/FormField';
import { ErrorMessage } from '@/components/auth/ErrorMessage';
import { Button } from '@/components/ui/button';

export default function OnpremLoginPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useI18nNavigate();
  const next = oauthAuthorizeResumeUrl(params) || getSafeNextPath(params.get('next'));
  const session = useAuthSession();
  const userId = session.data?.user?.id;
  useEffect(() => {
    if (session.isPending || !userId) return;
    if (next) window.location.href = next;
    else navigate('/');
  }, [next, navigate, userId, session.isPending]);
  const { formData, error, isLoading, handleChange, handleSubmit } = useAuthForm({
    initialData: { username: '', password: '' },
    onSubmit: data => apiClient.login(data),
  });
  return <>
    <AuthPageIntro badge={t('auth.login.badge')} title={t('auth.login.title')} />
    {error && <ErrorMessage message={error} />}
    <form onSubmit={handleSubmit} className="space-y-5">
      <FormField id="username" name="username" type="text" label={t('auth.fields.username.label')} value={formData.username} onChange={handleChange} required autoComplete="username" />
      <FormField id="password" name="password" type="password" label={t('auth.fields.password.label')} value={formData.password} onChange={handleChange} required autoComplete="current-password" />
      <Button type="submit" variant="solid" size="lg" className="w-full" disabled={isLoading}>{t('auth.login.submit')}</Button>
    </form>
    <p className="mt-6">{t('onprem.loginHelp')}</p>
  </>;
}

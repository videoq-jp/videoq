import { useTranslation } from 'react-i18next';
import { AppPageHeader } from '@/components/layout/AppPageHeader';
import { MessageAlert } from '@/components/common/MessageAlert';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { buttonVariants } from '@/components/ui/button-styles';
import { LIMIT_SLOT } from '@/lib/pricing-island';

// The pricing page as a static document (issue #2010 follow-up). Every control the page can
// need is rendered here, hidden; `pricing-island-dom.ts` shows the right ones once the catalog
// and the account state are known. Keep the branches in step with PricingPage.tsx.

const PLANS = ['free', 'basic', 'pro'] as const;
const solid = buttonVariants({ variant: 'solid' });
const outline = buttonVariants({ variant: 'outline' });

export function PricingDocument() {
  const { t } = useTranslation();
  return (
    <>
      <AppPageHeader title={t('pricing.title')} description={t('pricing.subtitle')} />
      <div data-pricing-canceled hidden className="mb-6"><MessageAlert type="warning" message={t('pricing.canceled')} /></div>
      <div data-pricing-error hidden className="mb-6 space-y-2">
        <MessageAlert type="error" message={t('pricing.catalogUnavailable')} />
        <button type="button" data-pricing-retry className={outline}>{t('pricing.retry')}</button>
      </div>
      <div data-pricing-action-error hidden className="mb-6"><MessageAlert type="error" message={t('pricing.actionFailed')} /></div>

      <fieldset data-pricing-interval data-solid={solid} data-outline={outline} className="mb-8 flex gap-2">
        <legend className="sr-only">{t('pricing.title')}</legend>
        {(['month', 'year'] as const).map(interval => (
          <label key={interval} className={`${interval === 'month' ? solid : outline} cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-4`}>
            <input type="radio" name="billing-interval" value={interval} defaultChecked={interval === 'month'} className="sr-only" />
            {t(interval === 'month' ? 'pricing.monthly' : 'pricing.yearly')}
          </label>
        ))}
      </fieldset>

      <div data-pricing-loading className="flex justify-center py-24"><LoadingSpinner /></div>
      <div data-pricing-cards hidden className="grid gap-6 md:grid-cols-3">
        {PLANS.map(code => (
          <section key={code} data-plan={code} hidden className="flex flex-col border border-solid-gray-420 p-6">
            <h2 className="mb-2 text-std-18B-160">{t(`pricing.plans.${code}.name`)}</h2>
            <p className="mb-4 text-std-17N-170 text-solid-gray-700">{t(`pricing.plans.${code}.blurb`)}</p>
            <p data-price data-per-month={t('pricing.perMonth')} data-per-year={t('pricing.perYear')} className="mb-6 text-std-20B-150 text-solid-gray-800">
              {code === 'free' ? t('pricing.freePrice') : ''}
            </p>
            <ul className="mb-6 flex-1 space-y-2 text-std-17N-170 text-solid-gray-700">
              <li data-limit="storage_limit_gb" data-template={t('pricing.limits.storage', { gb: LIMIT_SLOT })} />
              <li data-limit="processing_limit_minutes" data-template={t('pricing.limits.processing', { minutes: LIMIT_SLOT })} />
              <li data-limit="ai_answers_limit" data-template={t('pricing.limits.answers', { count: LIMIT_SLOT })} />
              <li data-limit="monthly_upload_limit_gb" data-template={t('pricing.limits.monthlyUpload', { gb: LIMIT_SLOT })} />
              <li data-limit="youtube_imports_limit" hidden data-template={t('pricing.limits.youtubeImports', { count: LIMIT_SLOT })} />
            </ul>
            <a data-action="signup" hidden href="/signup" className={code === 'free' ? outline : solid}>
              {t(code === 'free' ? 'pricing.startFree' : 'pricing.signUpToSubscribe')}
            </a>
            <button type="button" data-action="loading" hidden disabled className={solid}>{t('pricing.loadingAccount')}</button>
            <button type="button" data-action="unavailable" hidden disabled className={solid}>{t('pricing.accountUnavailable')}</button>
            <p data-action="current" hidden className="text-std-17N-170 text-solid-gray-600">{t('pricing.currentPlan')}</p>
            <button type="button" data-action="portal-manage" hidden className={outline}>{t('pricing.manage')}</button>
            <button type="button" data-action="portal-change" hidden className={outline}>{t('pricing.changePlan')}</button>
            <button type="button" data-action="checkout" hidden className={solid}>{t('pricing.subscribe')}</button>
          </section>
        ))}
      </div>
      <p className="mt-6 text-std-17N-170 text-solid-gray-600">{t('pricing.ownerNote')}</p>
      <p className="mt-2 text-std-17N-170 text-solid-gray-600">{t('pricing.publicCoursesNote')}</p>
    </>
  );
}

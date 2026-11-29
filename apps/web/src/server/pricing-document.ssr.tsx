import { Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server.edge';
import { StaticRouter } from 'react-router';
import { I18nextProvider, useTranslation } from 'react-i18next';
import i18n from '@/i18n/config';
import { AppFooter } from '@/components/layout/AppFooter';
import { DocumentNavigation } from '@/components/layout/DocumentNavigation';
import { APP_CONTAINER_CLASS } from '@/components/layout/layoutTokens';
import { AppPageHeader } from '@/components/layout/AppPageHeader';
import { Button } from '@/components/ui/button';
import { planPurchaseAction } from '@/application/plan-purchase';
import type { PricingDocumentModel } from './pricing-model';

function PricingContent({ model }: { model: PricingDocumentModel }) {
  const { t } = useTranslation();
  const base = `${model.locale === 'en' ? '/en' : ''}/pricing`;
  const next = `${base}?interval=${model.interval}`;
  return <>
    <AppPageHeader title={t('pricing.title')} description={t('pricing.subtitle')} />
    {model.canceled && <p role="status" className="mb-6">{t('pricing.canceled')}</p>}
    {model.actionFailed && <p role="alert" className="mb-6">{t('pricing.actionFailed')}</p>}
    {model.unavailable && <div role="alert" className="mb-6"><p>{t('pricing.catalogUnavailable')}</p>
      <a className="site-inline-link" href={next}>{t('pricing.retry')}</a></div>}
    <fieldset className="pricing-document" data-pricing-interval>
      <legend className="sr-only">{model.locale === 'en' ? 'Billing interval' : '請求間隔'}</legend>
      {(['month', 'year'] as const).map(interval => <Fragment key={interval}>
        <input className="sr-only" type="radio" name="billing-interval" id={`pricing-${interval}`} value={interval} defaultChecked={model.interval === interval} />
        <Button asChild variant="outline" className="mb-8 mr-2"><label htmlFor={`pricing-${interval}`}>{t(interval === 'month' ? 'pricing.monthly' : 'pricing.yearly')}</label></Button>
      </Fragment>)}
      {(['month', 'year'] as const).map(interval => <div key={interval} data-pricing-period={interval} className="grid gap-6 md:grid-cols-3">
      {model.plans.filter(plan => plan.code === 'free' || plan.interval === interval).map(plan => {
        const action = planPurchaseAction(model.currentPlan, plan.code);
        const price = new Intl.NumberFormat(model.locale === 'ja' ? 'ja-JP' : 'en-US', {
          style: 'currency', currency: plan.currency.toUpperCase(), currencyDisplay: plan.currency === 'usd' ? 'code' : 'symbol',
        }).format(plan.currency === 'usd' ? plan.unit_amount / 100 : plan.unit_amount);
        return <section key={plan.code} className={`flex flex-col border border-solid-gray-420 p-6 ${plan.code === model.currentPlan ? 'border-2 border-blue-900' : ''}`}>
          <h2 className="mb-2 text-std-20B-150">{t(`pricing.plans.${plan.code}.name`)}</h2>
          <p className="mb-4 text-std-17N-170">{t(`pricing.plans.${plan.code}.blurb`)}</p>
          <p className="mb-6 text-std-20B-150">{plan.code === 'free' ? t('pricing.freePrice') : `${price}${t(interval === 'year' ? 'pricing.perYear' : 'pricing.perMonth')}`}</p>
          <ul className="mb-6 flex-1 space-y-2 text-std-17N-170">
            <li>{t('pricing.limits.storage', { gb: plan.entitlements.storage_limit_gb })}</li>
            <li>{t('pricing.limits.processing', { minutes: plan.entitlements.processing_limit_minutes })}</li>
            <li>{t('pricing.limits.answers', { count: plan.entitlements.ai_answers_limit })}</li>
            <li>{t('pricing.limits.monthlyUpload', { gb: plan.entitlements.monthly_upload_limit_gb })}</li>
          </ul>
          {model.unavailable ? <p>{t('pricing.accountUnavailable')}</p>
            : !model.authenticated ? <Button asChild><a href={plan.code === 'free' ? `${model.locale === 'en' ? '/en' : ''}/signup` : `${model.locale === 'en' ? '/en' : ''}/signup?next=${encodeURIComponent(`${base}?interval=${interval}`)}`}>{t(plan.code === 'free' ? 'pricing.startFree' : 'pricing.signUpToSubscribe')}</a></Button>
            : action === 'current' ? <p>{t('pricing.currentPlan')}</p>
            : <form method="post" action={`${base}/${action}`}>
              <input type="hidden" name="interval" value={interval} />
              {action === 'checkout' && <input type="hidden" name="lookupKey" value={plan.lookup_key ?? ''} />}
              <Button type="submit" disabled={action === 'checkout' && !plan.lookup_key}>{t(action === 'portal' ? (plan.code === model.currentPlan ? 'pricing.manage' : 'pricing.changePlan') : 'pricing.subscribe')}</Button>
            </form>}
        </section>;
      })}
      </div>)}
    </fieldset>
    <p className="mt-6 text-std-17N-170 text-solid-gray-600">{t('pricing.ownerNote')}</p>
  </>;
}

/** HTML-only SSR, deliberately without React bootstrap or hydration. */
export async function renderPricingDocument(model: PricingDocumentModel, template: string): Promise<string> {
  const translations = i18n.cloneInstance({ lng: model.locale });
  await translations.changeLanguage(model.locale);
  const body = renderToStaticMarkup(<I18nextProvider i18n={translations}><StaticRouter location={`${model.locale === 'en' ? '/en' : ''}/pricing`}>
    <div className="flex min-h-screen flex-col bg-background text-solid-gray-800">
      <DocumentNavigation path="/pricing" authenticated={model.authenticated} admin={model.admin} locale={model.locale} search={model.search ?? `?interval=${model.interval}`} />
      <main className={`mx-auto w-full flex-1 pb-36 pt-12 lg:pt-20 ${APP_CONTAINER_CLASS}`}><PricingContent model={model} /></main>
      <AppFooter />
    </div>
  </StaticRouter></I18nextProvider>);
  const start = '<!--videoq:pricing-->';
  const end = '<!--/videoq:pricing-->';
  const from = template.indexOf(start);
  const to = template.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error('Pricing document template missing');
  return template.slice(0, from + start.length) + body + template.slice(to);
}

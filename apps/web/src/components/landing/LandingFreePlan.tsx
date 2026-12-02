import { PLAN_CATALOG } from '@videoq/domain/billing-catalog';
import { Button } from '@/components/ui/button';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from '@/lib/i18n';
import { trpc } from '@/lib/trpc';
import { trackLandingEvent } from '@/lib/landingAnalytics';

export function LandingFreePlan() {
  const catalog = useQuery(trpc.billing.plans.queryOptions(undefined, {
    staleTime: 5 * 60_000,
    retry: false,
  }));
  const plan = catalog.data?.find(item => item.code === 'free');

  return <FreePlanView plan={plan} pending={catalog.isPending} />;
}

/** Free entitlements share the API's release-versioned domain source. */
export function StaticLandingFreePlan() {
  const e = PLAN_CATALOG.free.entitlements;
  return <FreePlanView plan={{ entitlements: {
    processing_limit_minutes: e.processingLimitMinutes, ai_answers_limit: e.aiAnswersLimit,
    storage_limit_gb: e.storageLimitGb, monthly_upload_limit_gb: e.monthlyUploadLimitGb,
  } }} />;
}

function FreePlanView({ plan, pending = false }: { plan?: { entitlements: {
  processing_limit_minutes: number; ai_answers_limit: number;
  storage_limit_gb: number; monthly_upload_limit_gb: number;
} }; pending?: boolean }) {
  const { t } = useTranslation();

  return (
    <section data-landing-placement="free" className="lp-free-plan lp-section" aria-labelledby="landing-free-title">
      <div>
        <p className="lp-eyebrow">{t('landing.free.eyebrow')}</p>
        <h2 id="landing-free-title">{t('landing.free.title')}</h2>
        <p className="lp-free-intro">{t('landing.free.intro')}</p>
        <p className="lp-reassurance"><Check size={15} aria-hidden="true" />{t('landing.startNote')}</p>
        <Button asChild className="lp-button"><Link href="/signup" onClick={() => trackLandingEvent('signup_click', 'free')}>
          {t('landing.start')}<ArrowRight size={17} aria-hidden="true" />
        </Link></Button>
        <Link href="/pricing" className="lp-text-link">{t('landing.next.pricing.title')}<ArrowRight size={15} aria-hidden="true" /></Link>
      </div>
      <div className="lp-free-details">
        {plan ? (
          <dl className="lp-free-limits">
            <div><dt>{t('landing.free.processing')}</dt><dd>{t('landing.free.minutes', { minutes: plan.entitlements.processing_limit_minutes })}</dd></div>
            <div><dt>{t('landing.free.answers')}</dt><dd>{t('landing.free.answerCount', { count: plan.entitlements.ai_answers_limit })}</dd></div>
            <div><dt>{t('landing.free.storage')}</dt><dd>{t('landing.free.gb', { gb: plan.entitlements.storage_limit_gb })}</dd></div>
            <div><dt>{t('landing.free.monthlyUpload')}</dt><dd>{t('landing.free.gb', { gb: plan.entitlements.monthly_upload_limit_gb })}</dd></div>
          </dl>
        ) : (
          <p className="lp-free-unavailable" role="status">{t(pending ? 'landing.free.loading' : 'landing.free.unavailable')}</p>
        )}
        <div className="lp-free-sample">
          <p>{t('landing.free.sampleNote')}</p>
        </div>
      </div>
    </section>
  );
}

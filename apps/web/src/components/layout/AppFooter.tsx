import { features } from '@/lib/deployment';
import { useTranslation } from 'react-i18next';
import { Link } from '@/lib/i18n';
import { UtilityLink } from '@/components/ui/utility-link';
import { AppFooterView } from './AppFooterView';

export function AppFooter() {
  const { t } = useTranslation();
  return <AppFooterView tagline={t('layout.authBranding.tagline')} links={(
<>
            <li><UtilityLink asChild>
              <Link href="/">{t('navigation.home')}</Link>
            </UtilityLink></li>
            {features.marketing && <>
            <li><UtilityLink asChild>
              <Link href="/pricing">{t('navigation.pricing')}</Link>
            </UtilityLink></li>
            <li><UtilityLink asChild>
              <Link href="/guides">{t('navigation.guides')}</Link>
            </UtilityLink></li>
            <li><UtilityLink asChild>
              <Link href="/terms">{t('legal.terms.title')}</Link>
            </UtilityLink></li>
            <li><UtilityLink asChild>
              <Link href="/privacy">{t('legal.privacy.title')}</Link>
            </UtilityLink></li>
            <li><UtilityLink asChild>
              <Link href="/refund">{t('legal.refund.title')}</Link>
            </UtilityLink></li>
            <li><UtilityLink asChild>
              <Link href="/legal">{t('legal.scta.shortTitle')}</Link>
            </UtilityLink></li>
            </>}
            <li><UtilityLink asChild>
              <Link href="/login">{t('auth.login.submit')}</Link>
            </UtilityLink></li>
            {features.publicSignup && <li><UtilityLink asChild>
              <Link href="/signup">{t('auth.signup.submit')}</Link>
            </UtilityLink></li>}
</>

  )} />;
}

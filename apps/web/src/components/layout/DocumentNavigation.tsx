import { useTranslation } from 'react-i18next';
import { localizedPath, type SiteLocale } from '@/lib/seo';
import { APP_CONTAINER_CLASS } from './layoutTokens';

export function DocumentNavigation({ path, locale, search = '' }: { path: string; locale: SiteLocale; search?: string }) {
  const { t } = useTranslation();
  return <header className="border-b border-solid-gray-200 bg-white">
    <nav aria-label={locale === 'en' ? 'Main navigation' : 'メインナビゲーション'}
      className={`mx-auto flex flex-wrap items-center gap-6 py-5 ${APP_CONTAINER_CLASS}`}>
      <a href={localizedPath('/', locale)} className="mr-auto text-std-24B-150">VideoQ</a>
      <a href={localizedPath('/guides', locale)}>{t('navigation.guides')}</a>
      <a href={localizedPath('/pricing', locale)}>{t('navigation.pricing')}</a>
      <a href={localizedPath('/login', locale)}>{t('auth.login.submit')}</a>
      <a href={localizedPath('/signup', locale)}>{t('auth.signup.submit')}</a>
      <a href={localizedPath(path, locale === 'ja' ? 'en' : 'ja') + search} hrefLang={locale === 'ja' ? 'en' : 'ja'}
        lang={locale === 'ja' ? 'en' : 'ja'} data-public-locale={locale === 'ja' ? 'en' : 'ja'}>
        {locale === 'ja' ? 'English' : '日本語'}
      </a>
    </nav>
  </header>;
}


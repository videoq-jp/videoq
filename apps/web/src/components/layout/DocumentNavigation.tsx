import { useTranslation } from 'react-i18next';
import { localizedPath, type SiteLocale } from '@/lib/seo';
import { features } from '@/lib/deployment';
import { AppHeaderView } from './AppHeaderView';
import { BrandLogo } from './BrandLogo';
import { SiteMenuIcon, SiteLanguageArrowIcon } from './SiteHeaderIcons';
import { dropdownLinkClass } from './headerStyles';
import { HamburgerMenuButton } from '@/components/ui/hamburger-menu-button';
import { LanguageSelector, LanguageSelectorButton, LanguageSelectorGlobeIcon, LanguageSelectorMenu, LanguageSelectorMenuItem } from '@/components/ui/language-selector';

export function DocumentNavigation({ path, locale, search = '', authenticated = false, admin = false }: { path: string; locale: SiteLocale; search?: string; authenticated?: boolean; admin?: boolean }) {
  const { t } = useTranslation();
  const href = (value: string) => localizedPath(value, locale);
  const nav = [['/', 'home'], ...(authenticated ? [['/videos', 'videoLibrary'], ['/videos/courses', 'coursesNav']] : []), ...(features.billing ? [['/pricing', 'pricing']] : []), ...(authenticated ? [['/settings', 'settings']] : []), ...(authenticated && admin ? [['/admin', 'admin']] : [])];
  const languages = ['en', 'ja'] as const;
  const labels = { en: 'English', ja: '日本語' };
  const languageLink = (code: SiteLocale) => localizedPath(path, code) + search;
  const sessionControl = (className: string) => authenticated ? <button type="button" className={className} data-public-logout={href('/login')}>{t('navigation.logout')}</button> : <a href={href('/login')} className={className}>{t('auth.login.submit')}</a>;
  return <div className="contents" data-public-header>
    <AppHeaderView
      brand={<a href={href('/')} className="site-header-logo text-std-20B-150"><BrandLogo /></a>}
      navigation={<nav className="site-header-desktop" aria-label={t('navigation.menu')}><ul className="site-header-menu">{nav.map(([target, key]) => <li key={target} className="shrink-0"><a href={href(target)} className="site-header-item" aria-current={target === path ? 'page' : undefined}>{t(`navigation.${key}`)}</a></li>)}</ul></nav>}
      language={<div className="site-header-desktop relative" data-public-language-root><LanguageSelector>
        <LanguageSelectorButton className="site-header-language" data-public-header-toggle="language" aria-expanded={false} aria-controls="document-language-menu"><LanguageSelectorGlobeIcon /><span>Language</span><SiteLanguageArrowIcon className="transition-transform" /></LanguageSelectorButton>
        <div id="document-language-menu" className="site-header-language-menu absolute top-full z-50" data-public-header-panel="language" hidden><LanguageSelectorMenu>
          {languages.map(code => <LanguageSelectorMenuItem key={code} href={languageLink(code)} lang={code} hrefLang={code} data-public-locale={code} isCurrent={locale === code} checkIcon={<path transform="scale(1.2)" d="M8.57441 14.4169L4.12891 9.9714L5.01993 9.0804L8.57441 12.6349L16.2122 4.99707L17.1032 5.88807L8.57441 14.4169Z" />}>{labels[code]}</LanguageSelectorMenuItem>)}
        </LanguageSelectorMenu></div>
      </LanguageSelector></div>}
      session={<div className="site-header-desktop">{sessionControl('site-header-item')}</div>}
      menuButton={<HamburgerMenuButton className="site-header-item site-header-toggle" data-public-header-toggle="menu" aria-expanded={false} aria-controls="document-main-menu"><span data-public-menu-closed className="contents"><SiteMenuIcon /><span data-public-menu-label>{t('navigation.menu')}</span></span><span data-public-menu-open className="contents" hidden><SiteMenuIcon open /><span data-public-menu-label>{t('navigation.closeMenu')}</span></span></HamburgerMenuButton>}
    >
      <button type="button" tabIndex={-1} data-public-header-backdrop hidden className="fixed top-[var(--app-header-offset,5rem)] inset-x-0 bottom-0 z-40 cursor-default bg-black/20" aria-label={t('navigation.closeMenu')} />
      <div id="document-main-menu" className="site-header-dropdown" data-public-header-panel="menu" hidden><nav className="site-header-dropdown-content" aria-label={t('navigation.menu')}><div className="site-header-dropdown-grid">
        <ul className="site-header-dropdown-list grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">{nav.map(([target, key]) => <li key={target} className="flex min-h-12 items-center pl-5"><a href={href(target)} className={dropdownLinkClass} aria-current={target === path ? 'page' : undefined}>{t(`navigation.${key}`)}</a></li>)}</ul>
        <ul className="site-header-dropdown-list site-header-dropdown-secondary">
          {languages.map(code => <li key={code} className="flex min-h-12 items-center pl-5"><a href={languageLink(code)} lang={code} data-public-locale={code} className={`${dropdownLinkClass} bg-transparent text-left`} aria-current={locale === code ? 'true' : undefined}>{labels[code]}</a></li>)}
          <li className="flex min-h-12 items-center pl-5">{sessionControl(dropdownLinkClass)}</li>
          {features.publicSignup && !authenticated && <li><a href={href('/signup')} className={dropdownLinkClass}>{t('landing.start')}</a></li>}
        </ul>
      </div></nav></div>
      <noscript><nav data-public-navigation-fallback aria-label={t('navigation.menu')} className="mx-auto flex max-w-[90rem] flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4">
        {nav.map(([target, key]) => <a key={target} href={href(target)} className={dropdownLinkClass} aria-current={target === path ? 'page' : undefined}>{t(`navigation.${key}`)}</a>)}
        {features.marketing && <a href={href('/guides')} className={dropdownLinkClass}>{t('navigation.guides')}</a>}
        {!authenticated && <a href={href('/login')} className={dropdownLinkClass}>{t('auth.login.submit')}</a>}
        {features.publicSignup && !authenticated && <a href={href('/signup')} className={dropdownLinkClass}>{t('landing.start')}</a>}
        {languages.map(code => <a key={code} href={languageLink(code)} lang={code} hrefLang={code} className={dropdownLinkClass} aria-current={locale === code ? 'true' : undefined}>{labels[code]}</a>)}
      </nav></noscript>
      <p role="alert" data-public-logout-error hidden>{t('navigation.logoutFailed')}</p>
    </AppHeaderView>
  </div>;
}

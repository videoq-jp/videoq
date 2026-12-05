import { BrowseSearchProvider } from '../components/browse/BrowseSearch';
import { LibrarySearchForm } from '../components/video/LibrarySearchForm';
import { MenuListItem, menuListItemVariants } from '../components/ui/menu-list';
import { BrowseWorkspace, BrowseNavigationList } from '../components/browse/BrowseWorkspace';
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { localizedPath } from '../lib/seo';
import { features } from '../lib/deployment';
import { APP_CONTAINER_CLASS } from '../components/layout/layoutTokens';
import { BrandLogo } from '../components/layout/BrandLogo';
import { AppHeaderView } from '../components/layout/AppHeaderView';
import { AppFooterView } from '../components/layout/AppFooterView';
import { SiteMenuIcon, SiteLanguageArrowIcon } from '../components/layout/SiteHeaderIcons';
import { dropdownLinkClass } from '../components/layout/headerStyles';
import { HamburgerMenuButton } from '../components/ui/hamburger-menu-button';
import { LanguageSelector, LanguageSelectorButton, LanguageSelectorGlobeIcon, LanguageSelectorMenu, LanguageSelectorMenuItem } from '../components/ui/language-selector';
import { UtilityLink } from '../components/ui/utility-link';
import { ApplicationLink } from './ApplicationLink';
import { ApplicationHeader, HeaderLanguageRoot, HeaderToggle, HeaderLanguageArrow, HeaderPanel, HeaderBackdrop, HeaderLocaleItem } from './ApplicationHeader';
import { LogoutButton } from './SessionBoundary';
import '../index.css';

const localeLabels = { en: 'English', ja: '日本語' };
const locales = ['en', 'ja'] as const;
export function ServerAppShell({ locale, t, admin, path, search = '', rawSearch = search, children }: {
  locale: 'ja' | 'en'; t: TFunction; admin: boolean; path: string; search?: string; rawSearch?: string; children: ReactNode;
}) {
  const browse = path === '/videos' || path === '/videos/courses';
  const href = (value: string) => localizedPath(value, locale);
  const nav = [['/videos', 'home'], ['/videos/courses', 'coursesNav'], ...(features.billing ? [['/pricing', 'pricing']] : []), ['/settings', 'settings'], ...(admin ? [['/admin', 'admin']] : [])];
  const footerLinks = [['/', 'navigation.home'], ...(features.marketing ? [['/pricing', 'navigation.pricing'], ['/guides', 'navigation.guides'], ['/terms', 'legal.terms.title'], ['/privacy', 'legal.privacy.title'], ['/refund', 'legal.refund.title'], ['/legal', 'legal.scta.shortTitle']] : []), ['/login', 'auth.login.submit'], ...(features.publicSignup ? [['/signup', 'auth.signup.submit']] : [])];
  const logout = (className: string) => <LogoutButton login={href('/login')} label={t('navigation.logout')} failureLabel={t('navigation.logoutFailed')} className={className} />;
  const parameters = new URLSearchParams(rawSearch);
  const shell = <div className={`flex min-h-screen flex-col bg-background text-solid-gray-800${browse ? ' browse-search-shell' : ''}`}>
    <ApplicationHeader browse={browse} localeHrefs={{ ja: localizedPath(path, 'ja') + search, en: localizedPath(path, 'en') + search }}>
      <AppHeaderView browse={browse} skipLabel={t('navigation.skipToContent')}
        search={path === '/videos' ? <LibrarySearchForm placement="header" label={t('videos.list.searchPlaceholder')} submitLabel={t('videos.list.searchSubmit')}
          value={parameters.get('q') ?? ''} hiddenFields={[...parameters].filter(([key]) => key !== 'q' && key !== 'page')} /> : undefined}
        brand={<ApplicationLink to={href('/videos')} className="site-header-logo text-std-20B-150"><BrandLogo /></ApplicationLink>}
        navigation={browse ? undefined : <nav className="site-header-desktop" aria-label={t('navigation.menu')}><ul className="site-header-menu">{nav.map(([target, label]) => <li key={target} className="shrink-0"><ApplicationLink to={href(target)} className="site-header-item" aria-current={target === path ? 'page' : undefined}>{t(`navigation.${label}`)}</ApplicationLink></li>)}</ul></nav>}
        language={<HeaderLanguageRoot><LanguageSelector>
          <HeaderToggle kind="language"><LanguageSelectorButton className="site-header-language"><LanguageSelectorGlobeIcon /><span>Language</span><HeaderLanguageArrow><SiteLanguageArrowIcon className="transition-transform" /></HeaderLanguageArrow></LanguageSelectorButton></HeaderToggle>
          <HeaderPanel kind="language"><div className="site-header-language-menu absolute top-full z-50"><LanguageSelectorMenu>
            {locales.map(code => <HeaderLocaleItem key={code} locale={code}><LanguageSelectorMenuItem lang={browse ? code : undefined} hrefLang={browse ? code : undefined} href={localizedPath(path, code) + search} isCurrent={locale === code} checkIcon={<path transform="scale(1.2)" d="M8.57441 14.4169L4.12891 9.9714L5.01993 9.0804L8.57441 12.6349L16.2122 4.99707L17.1032 5.88807L8.57441 14.4169Z" />}>{localeLabels[code]}</LanguageSelectorMenuItem></HeaderLocaleItem>)}
          </LanguageSelectorMenu></div></HeaderPanel>
        </LanguageSelector></HeaderLanguageRoot>}
        session={<div className="site-header-desktop">{logout('site-header-item')}</div>}
        menuButton={<HeaderToggle kind="menu" openContent={<><SiteMenuIcon open /><span>{t('navigation.closeMenu')}</span></>}><HamburgerMenuButton className="site-header-item site-header-toggle"><SiteMenuIcon /><span>{t('navigation.menu')}</span></HamburgerMenuButton></HeaderToggle>}
      >
        <HeaderBackdrop label={t('navigation.closeMenu')} />
        <HeaderPanel kind="menu"><div className="site-header-dropdown"><nav className="site-header-dropdown-content" aria-label={t('navigation.menu')}><div className="site-header-dropdown-grid">
          <ul className="site-header-dropdown-list grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">{nav.map(([target, label]) => <li key={target} className="flex min-h-12 items-center pl-5"><ApplicationLink to={href(target)} className={dropdownLinkClass} aria-current={target === path ? 'page' : undefined}>{t(`navigation.${label}`)}</ApplicationLink></li>)}</ul>
          <ul className="site-header-dropdown-list site-header-dropdown-secondary">
            {locales.map(code => <HeaderLocaleItem key={code} locale={code}><li className="flex min-h-12 items-center pl-5"><button type="button" lang={code} className={`${dropdownLinkClass} bg-transparent text-left`} aria-current={locale === code ? 'true' : undefined}>{localeLabels[code]}</button></li></HeaderLocaleItem>)}
            <li className="flex min-h-12 items-center pl-5">{logout(`${dropdownLinkClass} bg-transparent text-left`)}</li>
          </ul>
        </div></nav></div></HeaderPanel>
      </AppHeaderView>
    </ApplicationHeader>
    {browse ? <BrowseWorkspace navigation={<BrowseNavigationList label={t('navigation.primary')}>{nav.map(([target, label]) => <MenuListItem key={target}>
      <ApplicationLink data-type="standard" data-size="regular" data-current={target === path ? '' : undefined} to={href(target)} className={menuListItemVariants()} aria-current={target === path ? 'page' : undefined} reloadDocument={target === '/pricing' || undefined}>{t(`navigation.${label}`)}</ApplicationLink>
    </MenuListItem>)}</BrowseNavigationList>}>{children}</BrowseWorkspace> : <main className={`mx-auto w-full flex-1 pb-36 pt-12 lg:pt-20 ${APP_CONTAINER_CLASS}`}>{children}</main>}
    <AppFooterView tagline={t('layout.authBranding.tagline')} links={<>{footerLinks.map(([target, key]) => <li key={target}><UtilityLink asChild>{features.marketing && target !== '/' && target !== '/login' && target !== '/signup' ? <a href={href(target)}>{t(key)}</a> : <ApplicationLink to={href(target)}>{t(key)}</ApplicationLink>}</UtilityLink></li>)}</>} />
  </div>;
  return <BrowseSearchProvider>{shell}</BrowseSearchProvider>;
}

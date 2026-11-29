/// <reference types="node" />
import { renderToStaticMarkup } from 'react-dom/server';
import { Route, Routes, StaticRouter } from 'react-router';
import { I18nextProvider } from 'react-i18next';
import i18n from '@/i18n/config';
import { DocumentNavigation } from '@/components/layout/DocumentNavigation';
import { AppFooter } from '@/components/layout/AppFooter';
import { APP_CONTAINER_CLASS } from '@/components/layout/layoutTokens';
import { absoluteUrl, hreflangEntries, localizedPath, type SiteLocale } from '@/lib/seo';
import { resolveFirstByteCopy } from '@/lib/pageCopy';
import GuideIndexPage from '@/pages/GuideIndexPage';
import GuidePage from '@/pages/GuidePage';
import LandingPage from '@/pages/LandingPage';
import LegalPage from '@/pages/LegalPage';

/** Build-only rendering: no auth/query providers, browser entry or hydration. */
export async function renderPublicDocument(path: string, locale: SiteLocale): Promise<string> {
  const translations = i18n.cloneInstance({ lng: locale });
  await translations.changeLanguage(locale);
  const url = localizedPath(path, locale);
  return renderToStaticMarkup(<I18nextProvider i18n={translations}><StaticRouter location={url}>
    <div className="flex min-h-screen flex-col bg-background text-solid-gray-800">
      <DocumentNavigation path={path} locale={locale} />
      <main className={`mx-auto w-full flex-1 pb-36 pt-12 lg:pt-20 ${APP_CONTAINER_CLASS}`}>
        <Routes>
          <Route path="/" element={<LandingPage staticDocument />} />
          <Route path="/en" element={<LandingPage staticDocument />} />
          {['/pricing', '/en/pricing'].map(path => <Route key={path} path={path} element={<>
            <h1 className="mb-6 text-std-32B-150">{translations.t('pricing.title')}</h1>
            <p className="mb-6">{translations.t('pricing.subtitle')}</p>
            <div role="alert"><p>{translations.t('pricing.catalogUnavailable')}</p><a href={url}>{translations.t('pricing.retry')}</a></div>
          </>} />)}
          <Route path="/:locale?/guides" element={<GuideIndexPage />} />
          <Route path="/:locale?/guides/:slug" element={<GuidePage />} />
          <Route path="/:locale?/terms" element={<LegalPage page="terms" />} />
          <Route path="/:locale?/privacy" element={<LegalPage page="privacy" />} />
          <Route path="/:locale?/refund" element={<LegalPage page="refund" />} />
          <Route path="/:locale?/legal" element={<LegalPage page="scta" />} />
        </Routes>
      </main>
      <AppFooter />
    </div>
  </StaticRouter></I18nextProvider>);
}


export function publicDocumentMetadata(path: string, locale: SiteLocale) {
  return { ...resolveFirstByteCopy(locale, path), locale,
    canonical: absoluteUrl(path, locale), alternates: hreflangEntries(path) };
}

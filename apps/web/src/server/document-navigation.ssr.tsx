import { renderToStaticMarkup } from 'react-dom/server.edge';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { DocumentNavigation } from '../components/layout/DocumentNavigation';

export async function renderDocumentNavigation(model: { path: string; locale: 'ja' | 'en'; search: string; authenticated: boolean; admin: boolean }) {
  const translations = i18n.cloneInstance({ lng: model.locale });
  await translations.changeLanguage(model.locale);
  return renderToStaticMarkup(<I18nextProvider i18n={translations}><DocumentNavigation {...model} /></I18nextProvider>);
}

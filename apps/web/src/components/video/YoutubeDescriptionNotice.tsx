import i18n from '@/i18n/config';
import { useTranslation } from 'react-i18next';
import en from '@/i18n/locales/en/youtubeDescription.json';
import ja from '@/i18n/locales/ja/youtubeDescription.json';

i18n.addResourceBundle('en', 'youtubeDescription', en);
i18n.addResourceBundle('ja', 'youtubeDescription', ja);
export default function YoutubeDescriptionNotice() {
  const { t } = useTranslation();
  return <p id="youtube-description-notice" className="text-sm text-solid-gray-700">{t('youtubeDescription:notice')}</p>;
}

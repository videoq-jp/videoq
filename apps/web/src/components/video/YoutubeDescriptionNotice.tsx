import '@/i18n/youtube-description';
import { useTranslation } from 'react-i18next';
export default function YoutubeDescriptionNotice() {
  const { t } = useTranslation();
  return <p id="youtube-description-notice" className="text-sm text-solid-gray-700">{t('youtubeDescription:notice')}</p>;
}

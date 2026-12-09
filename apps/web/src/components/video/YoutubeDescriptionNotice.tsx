import '@/i18n/youtube-description';
import { useTranslation } from 'react-i18next';
export default function YoutubeDescriptionNotice({ id = 'youtube-description-notice', message = 'notice' }: { id?: string; message?: 'notice' | 'readOnly' }) {
  const { t } = useTranslation();
  return <p id={id} className="text-sm text-solid-gray-700">{t(`youtubeDescription:${message}`)}</p>;
}

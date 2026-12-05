'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { AuthProvider } from '../components/auth/AuthProvider';
import { FeedbackProvider } from '../components/common/FeedbackProvider';
import { VideoUploadModal } from '../components/video/VideoUploadModal';
import { TagManagementModal } from '../components/video/TagManagementModal';
import { createAppQueryClient } from '../lib/queryClient';
import { BrowseLoadingStatus } from '../components/video/BrowseProgress';

const subscribe = (listener: () => void) => { i18n.on('languageChanged', listener); return () => { i18n.off('languageChanged', listener); }; };
export default function LibraryDialogs({ kind, locale, onClose }: { kind: 'upload' | 'tags'; locale: 'ja' | 'en'; onClose: () => void }) {
  const [client] = useState(createAppQueryClient);
  const language = useSyncExternalStore(subscribe, () => i18n.language, () => locale);
  useEffect(() => { void i18n.changeLanguage(locale); }, [locale]);
  if (language !== locale) return <BrowseLoadingStatus label={locale === 'en' ? 'Loading' : '読み込み中'} />;
  return <I18nextProvider i18n={i18n}><AuthProvider initialQueryClient={client}><FeedbackProvider>
    {kind === 'upload' ? <VideoUploadModal inline isOpen onClose={onClose} /> : <TagManagementModal inline isOpen onClose={onClose} />}
  </FeedbackProvider></AuthProvider></I18nextProvider>;
}

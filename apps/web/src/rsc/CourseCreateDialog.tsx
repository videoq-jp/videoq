'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { AuthProvider } from '../components/auth/AuthProvider';
import { VideoCourseCreateModal } from '../components/video/VideoCourseCreateModal';
import { useCreateVideoCourseMutation } from '../hooks/useVideoCoursesPageData';
import { createAppQueryClient } from '../lib/queryClient';
import { BrowseLoadingStatus } from '../components/video/BrowseProgress';

const subscribe = (listener: () => void) => { i18n.on('languageChanged', listener); return () => { i18n.off('languageChanged', listener); }; };
function CreateDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateVideoCourseMutation();
  return <VideoCourseCreateModal inline isOpen onClose={onClose} onCreate={async (name, description) => { await create.mutateAsync({ name, description }); }} />;
}

/** Loaded only after the original create control is activated. */
export default function CourseCreateDialog({ locale, loadingLabel, onClose }: { locale: 'ja' | 'en'; loadingLabel: string; onClose: () => void }) {
  const [client] = useState(createAppQueryClient);
  const language = useSyncExternalStore(subscribe, () => i18n.language, () => locale);
  useEffect(() => { void i18n.changeLanguage(locale); }, [locale]);
  if (language !== locale) return <BrowseLoadingStatus label={loadingLabel} />;
  return <I18nextProvider i18n={i18n}><AuthProvider initialQueryClient={client}><CreateDialog onClose={onClose} /></AuthProvider></I18nextProvider>;
}

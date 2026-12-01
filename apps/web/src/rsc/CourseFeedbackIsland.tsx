'use client';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { FeedbackProvider } from '../components/common/FeedbackProvider';
import { useConfirm, useToast } from '../components/common/feedback';
import type { CourseFeedbackIslandProps } from './course-feedback-contract';

const subscribe = (changed: () => void) => { i18n.on('languageChanged', changed); return () => { i18n.off('languageChanged', changed); }; };
function Register({ register }: Pick<CourseFeedbackIslandProps, 'register'>) {
  const requestConfirmation = useConfirm(), toast = useToast();
  const service = useMemo(() => ({ requestConfirmation, toast }), [requestConfirmation, toast]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) register(service); });
    return () => { active = false; register(null); };
  }, [register, service]);
  return null;
}
/** The existing dialog, notifications and translations load only after an action. */
export default function CourseFeedbackIsland({ locale, register }: CourseFeedbackIslandProps) {
  const language = useSyncExternalStore(subscribe, () => i18n.language, () => locale);
  useEffect(() => { void i18n.changeLanguage(locale); }, [locale]);
  if (language !== locale) return null;
  return <I18nextProvider i18n={i18n}><FeedbackProvider><Register register={register} /></FeedbackProvider></I18nextProvider>;
}

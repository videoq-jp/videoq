'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { AuthProvider } from '../components/auth/AuthProvider';
import { FeedbackProvider } from '../components/common/FeedbackProvider';
import { CourseQaPanel } from '../components/video/qa/CourseQaPanel';
import { InlineLoading } from '../components/common/InlineLoading';
import { useAuthSession } from '../lib/authSession';
import { createAppQueryClient } from '../lib/queryClient';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import type { CourseQaIslandProps } from './course-qa-contract';

const subscribe = (changed: () => void) => { i18n.on('languageChanged', changed); return () => { i18n.off('languageChanged', changed); }; };
function VerifiedQa(props: CourseQaIslandProps) {
  const session = useAuthSession();
  const owner = session.data?.user.id;
  useEffect(() => { if (!session.isPending && owner !== props.subject) notifySession(SESSION_CHECK_EVENT); }, [session.isPending, owner, props.subject]);
  if (session.isPending || owner !== props.subject) return <InlineLoading />;
  return <CourseQaPanel courseId={props.courseId} videoId={props.videoId} videoTitle={props.videoTitle} active={props.active && props.admitted} admitted={props.admitted}
    onVideoPlay={(id, time) => { if (props.admitted) props.onVideoPlay(id, time); }} />;
}
/** QA dependencies are fetched on the first QA activation, with an owner-local cache. */
export default function CourseQaIsland(props: CourseQaIslandProps) {
  const [client] = useState(createAppQueryClient);
  const language = useSyncExternalStore(subscribe, () => i18n.language, () => props.locale);
  useEffect(() => { void i18n.changeLanguage(props.locale); }, [props.locale]);
  if (language !== props.locale) return <p role="status">{props.locale === 'en' ? 'Loading' : '読み込み中'}</p>;
  return <I18nextProvider i18n={i18n}><AuthProvider initialQueryClient={client}><FeedbackProvider enabled={props.admitted}><VerifiedQa {...props} /></FeedbackProvider></AuthProvider></I18nextProvider>;
}

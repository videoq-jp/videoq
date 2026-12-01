'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { AuthProvider } from '../components/auth/AuthProvider';
import { FeedbackProvider } from '../components/common/FeedbackProvider';
import { ChatPanel } from '../components/chat/ChatPanel';
import { useAuthSession } from '../lib/authSession';
import { createAppQueryClient } from '../lib/queryClient';
import { trpc } from '../lib/trpc';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import type { CourseChatIslandProps } from './course-chat-contract';
const subscribe = (changed: () => void) => { i18n.on('languageChanged', changed); return () => { i18n.off('languageChanged', changed); }; };
function Chat(props: CourseChatIslandProps) {
  const course = useQuery(trpc.courses.get.queryOptions({ id: props.courseId }, { enabled: props.admitted }));
  const permitted = !!course.data && course.data.id === props.courseId && (course.data.access_role === 'owner' || course.data.access_role === 'member');
  const admissionError = course.error?.data?.code === 'UNAUTHORIZED' || course.error?.data?.code === 'FORBIDDEN';
  const admitted = props.admitted && permitted && !admissionError;
  const denied = !!course.data && !permitted;
  useEffect(() => { if (denied || admissionError) notifySession(SESSION_CHECK_EVENT); }, [denied, admissionError]);
  if (denied || (course.isError && !course.data)) return props.admitted ? props.failure : null;
  if (!course.data) return props.admitted ? props.loading : null;
  return <ChatPanel initialTab={props.initialTab} initialSend={props.initialSend} onInitialSendAccepted={props.onInitialSendAccepted} onComposerMount={props.onComposerMount} initialInput={props.initialInput} courseId={props.courseId} admitted={admitted} showTitle={false}
    showHistory={props.canManage && course.data?.access_role === 'owner'} className="min-h-0 flex-1 border-0"
    onComposerFocus={() => { if (admitted) props.onComposerFocus(); }}
    onVideoPlay={(id, time) => { if (admitted) props.onVideoPlay(id, time); }} />;
}
function VerifiedChat(props: CourseChatIslandProps) {
  const session = useAuthSession(), owner = session.data?.user.id, verified = !session.isPending && owner === props.subject;
  useEffect(() => { if (!session.isPending && owner !== props.subject) notifySession(SESSION_CHECK_EVENT); }, [session.isPending, owner, props.subject]);
  return <FeedbackProvider enabled={verified && props.admitted}>{verified ? <Chat {...props} /> : props.admitted ? props.loading : null}</FeedbackProvider>;
}
/** The complete existing chat and history implementation loads only on activation. */
export default function CourseChatIsland(props: CourseChatIslandProps) {
  return <ScopedChat key={JSON.stringify([props.subject, props.courseId, props.locale])} {...props} />;
}
function ScopedChat(props: CourseChatIslandProps) {
  const [client] = useState(createAppQueryClient);
  const language = useSyncExternalStore(subscribe, () => i18n.language, () => props.locale);
  useEffect(() => { void i18n.changeLanguage(props.locale); }, [props.locale]);
  if (language !== props.locale) return props.admitted ? props.loading : null;
  return <I18nextProvider i18n={i18n}><AuthProvider initialQueryClient={client}><VerifiedChat {...props} /></AuthProvider></I18nextProvider>;
}

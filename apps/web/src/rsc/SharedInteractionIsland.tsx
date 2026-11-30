'use client';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { FeedbackProvider } from '../components/common/FeedbackProvider';
import { useAuthSession } from '../lib/authSession';
import { createAppQueryClient } from '../lib/queryClient';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import { useSharedInteractionAdmission, type SharedInteractionScope } from './shared-interaction-admission';
import { SharedQaPresentation } from './SharedQaPresentation';

export type SharedIslandProps = SharedInteractionScope & { loading: ReactNode; failure: ReactNode };
const subscribe = (changed: () => void) => { i18n.on('languageChanged', changed); return () => { i18n.off('languageChanged', changed); }; };
/** Loaded with the interaction, never by the public initial Server view. */
export function SharedInteractionIsland(props: SharedIslandProps & { children: (admitted: boolean) => ReactNode }) {
  const session = useAuthSession(), owner = session.data?.user.id ?? null;
  const unavailable = !!session.error && session.error.status !== 401 && session.error.status !== 403;
  const verified = !session.isPending && !unavailable && owner === props.subject;
  useEffect(() => {
    if (!session.isPending && !unavailable && owner !== props.subject) notifySession(SESSION_CHECK_EVENT);
  }, [session.isPending, unavailable, owner, props.subject]);
  // Do not keep an old cache mounted through an observed identity change, even
  // when the parent still holds the previous expected subject (A -> B -> A).
  if (!verified) return <SharedQaPresentation>{unavailable ? props.failure : props.loading}</SharedQaPresentation>;
  return <ScopedInteraction key={JSON.stringify([owner, props.slug, props.courseId, props.locale])} {...props} />;
}
function ScopedInteraction(props: SharedIslandProps & { children: (admitted: boolean) => ReactNode }) {
  const [client] = useState(createAppQueryClient);
  const admitted = useSharedInteractionAdmission(props);
  const language = useSyncExternalStore(subscribe, () => i18n.language, () => props.locale);
  useEffect(() => { void i18n.changeLanguage(props.locale); }, [props.locale]);
  useEffect(() => () => { client.clear(); }, [client]);
  if (language !== props.locale) return <SharedQaPresentation>{props.loading}</SharedQaPresentation>;
  // Keep this cache local. AuthProvider's application-global replacement is for
  // the SPA; shared interaction islands must never acquire that global cache.
  return <I18nextProvider i18n={i18n}><QueryClientProvider client={client}>
    <FeedbackProvider enabled={admitted}>{props.children(admitted)}</FeedbackProvider>
  </QueryClientProvider></I18nextProvider>;
}

'use client';
import { cloneElement, lazy, memo, Suspense, useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useAuthSession } from '../lib/authSession';
import { SharedCourseAccess } from './SharedCourseAccess';
import { preparedElement } from './prepared-element';
const SharedCourseChatIsland = lazy(() => import('./SharedCourseChatIsland'));
const SharedCourseQaIsland = lazy(() => import('./SharedCourseQaIsland'));
import type { SharedCourseInteractionProps } from './shared-course-interaction-contract';
import { SharedQaOutputContext, SharedQaPresentation } from './SharedQaPresentation';
import { useCourseSelection } from './PreparedCourseSelection';
import { useCourseViewer } from './CourseViewer';

/** This module and its auth/query/chat dependencies are imported on interaction. */
export default function SharedCourseInteraction(props: SharedCourseInteractionProps) {
  return <SharedQaOutputContext value={props.qaOutput}><ScopedInteraction key={JSON.stringify([props.slug, props.courseId, props.locale])} {...props} /></SharedQaOutputContext>;
}
/** The controller stays above responsive slots. Its output never feeds its own props. */
export const PersistentSharedQa = memo(function PersistentSharedQa(props: Omit<SharedCourseInteractionProps, 'kind' | 'onComposerFocus' | 'onVideoPlay'>) {
  const selection = useCourseSelection(), viewer = useCourseViewer();
  return <SharedCourseInteraction {...props} kind="qa" videoId={selection.selectedId ?? undefined} videoTitle={selection.title}
    onComposerFocus={viewer.onComposerFocus} onVideoPlay={(id, time) => {
      if (selection.enabled) { selection.playFromTime(id, time); viewer.revealPlayer(); }
    }} />;
});
function ScopedInteraction(props: SharedCourseInteractionProps) {
  const session = useAuthSession(), owner = session.data?.user.id ?? null;
  const unavailable = !!session.error && session.error.status !== 401 && session.error.status !== 403;
  const verified = !session.isPending && !unavailable;
  const [identity, setIdentity] = useState<{ seen: boolean; owner: string | null; changed: boolean }>({ seen: false, owner: null, changed: false });
  if (verified && (!identity.seen || identity.owner !== owner)) {
    setIdentity({ seen: true, owner, changed: identity.changed || identity.seen });
  }
  const changed = identity.changed || (identity.seen && identity.owner !== owner);
  const { onOwnerChange, onInitialSendAccepted } = props;
  const [acceptedSends, setAcceptedSends] = useState<ReadonlySet<string>>(() => new Set());
  const acceptSend = useCallback((id: string) => { setAcceptedSends(previous => new Set([...previous, id])); onInitialSendAccepted?.(id); }, [onInitialSendAccepted]);
  useEffect(() => { if (verified) onOwnerChange?.(owner); }, [verified, owner, onOwnerChange]);
  const refreshing = useRef<Promise<unknown> | null>(null);
  const refetch = session.refetch;
  const refreshIdentity = useCallback(() => {
    // A mismatched Server response requests one authoritative cookie refresh.
    // Repeated notifications cannot start overlapping auth reads.
    if (!refreshing.current) refreshing.current = Promise.resolve().then(() => refetch()).catch(() => {}).finally(() => { refreshing.current = null; });
  }, [refetch]);
  if (!verified) return <SharedQaPresentation>{unavailable ? <>{props.failure}<InteractionRetry template={props.retry} retry={refreshIdentity} /></> : props.loading}</SharedQaPresentation>;
  const handoff = !changed && props.handoff?.subject === owner ? props.handoff : undefined;
  return <SharedCourseAccess {...props} subject={owner} onIdentityMismatch={refreshIdentity}>
    <Suspense fallback={<SharedQaPresentation>{props.loading}</SharedQaPresentation>}>{props.kind === 'chat' ? <SharedCourseChatIsland {...props} subject={owner} initialInput={handoff?.input} initialSend={handoff?.send && !acceptedSends.has(handoff.send.id) ? handoff.send : undefined} onInitialSendAccepted={acceptSend}
      sendSuggestedQuestions={!!props.suggestedQuestions} /> : <SharedCourseQaIsland {...props} subject={owner} />}</Suspense>
  </SharedCourseAccess>;
}

function InteractionRetry({ template, retry }: { template: ReactNode; retry: () => void }) {
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { onClick: retry });
}

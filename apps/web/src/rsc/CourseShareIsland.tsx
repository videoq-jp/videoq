'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { AuthProvider } from '../components/auth/AuthProvider';
import { FeedbackProvider } from '../components/common/FeedbackProvider';
import { ShareLinkDialog } from '../components/video/course-detail/ShareLinkDialog';
import { useShareLink } from '../hooks/useShareLink';
import { useAuthSession } from '../lib/authSession';
import { createAppQueryClient } from '../lib/queryClient';
import { trpc } from '../lib/trpc';
import { canManageCourse } from '../application/course-access';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import type { CourseDialogIslandProps } from './course-dialog-contract';
const subscribe = (changed: () => void) => { i18n.on('languageChanged', changed); return () => { i18n.off('languageChanged', changed); }; };
function Sharing(props: CourseDialogIslandProps) {
  const course = useQuery(trpc.courses.get.queryOptions({ id: props.courseId }, { enabled: props.open && props.admitted }));
  const permitted = !!course.data && course.data.id === props.courseId && canManageCourse(course.data);
  const admissionError = course.error?.data?.code === 'UNAUTHORIZED' || course.error?.data?.code === 'FORBIDDEN';
  const admitted = props.admitted && permitted && !admissionError;
  const share = useShareLink(permitted ? course.data : null, { enabled: admitted, onUpdated: props.onSaved });
  const denied = !!course.data && !permitted;
  useEffect(() => { if (denied || admissionError) notifySession(SESSION_CHECK_EVENT); }, [denied, admissionError]);
  if (denied || (course.isError && !course.data)) return props.open && props.admitted ? props.failure : null;
  if (!course.data) return props.open && props.admitted ? props.loading : null;
  return props.open ? <ShareLinkDialog key={course.data.share_slug ?? ''} isOpen enabled={admitted} shareSlug={course.data.share_slug ?? ''} {...share}
    onOpenChange={open => { if (!open) props.onClose(); }} onGenerate={share.generateShareLink} onDelete={() => { void share.deleteShareLink(); }} onCopy={() => { void share.copyShareLink(); }} /> : null;
}
function VerifiedSharing(props: CourseDialogIslandProps) {
  const session = useAuthSession(), owner = session.data?.user.id, verified = !session.isPending && owner === props.subject;
  useEffect(() => { if (!session.isPending && owner !== props.subject) notifySession(SESSION_CHECK_EVENT); }, [session.isPending, owner, props.subject]);
  return <FeedbackProvider enabled={verified && props.admitted}>{verified ? <Sharing {...props} /> : props.open && props.admitted ? props.loading : null}</FeedbackProvider>;
}
/** The complete existing sharing and clipboard implementation loads only on activation. */
export default function CourseShareIsland(props: CourseDialogIslandProps) {
  const [client] = useState(createAppQueryClient);
  const language = useSyncExternalStore(subscribe, () => i18n.language, () => props.locale);
  useEffect(() => { void i18n.changeLanguage(props.locale); }, [props.locale]);
  if (language !== props.locale) return props.open && props.admitted ? props.loading : null;
  return <I18nextProvider i18n={i18n}><AuthProvider initialQueryClient={client}><VerifiedSharing {...props} /></AuthProvider></I18nextProvider>;
}

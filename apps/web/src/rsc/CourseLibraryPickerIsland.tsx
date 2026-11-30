'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { AuthProvider } from '../components/auth/AuthProvider';
import { FeedbackProvider } from '../components/common/FeedbackProvider';
import { PickFromLibraryDialog } from '../components/video/course-detail/PickFromLibraryDialog';
import { useAuthSession } from '../lib/authSession';
import { createAppQueryClient } from '../lib/queryClient';
import { trpc } from '../lib/trpc';
import { canManageCourse } from '../application/course-access';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import type { CourseDialogIslandProps } from './course-dialog-contract';
const subscribe = (changed: () => void) => { i18n.on('languageChanged', changed); return () => { i18n.off('languageChanged', changed); }; };
function Picker(props: CourseDialogIslandProps) {
  const course = useQuery(trpc.courses.get.queryOptions({ id: props.courseId }, { enabled: props.open && props.admitted }));
  const denied = !!course.data && (course.data.id !== props.courseId || !canManageCourse(course.data));
  const admissionError = course.error?.data?.code === 'UNAUTHORIZED' || course.error?.data?.code === 'FORBIDDEN';
  useEffect(() => { if (denied || admissionError) notifySession(SESSION_CHECK_EVENT); }, [denied, admissionError]);
  if (denied || (course.isError && !course.data)) return props.open && props.admitted ? props.failure : null;
  if (!course.data) return props.open && props.admitted ? props.loading : null;
  return <PickFromLibraryDialog courseId={props.courseId} course={course.data} isOpen={props.open} enabled={props.admitted && !admissionError}
    onOpenChange={open => { if (!open) props.onClose(); }} onVideosAdded={props.onSaved} />;
}
function VerifiedPicker(props: CourseDialogIslandProps) {
  const session = useAuthSession(), owner = session.data?.user.id;
  useEffect(() => { if (!session.isPending && owner !== props.subject) notifySession(SESSION_CHECK_EVENT); }, [session.isPending, owner, props.subject]);
  if (session.isPending || owner !== props.subject) return props.open && props.admitted ? props.loading : null;
  return <Picker {...props} />;
}
/** The original complete picker and private API dependencies load after activation. */
export default function CourseLibraryPickerIsland(props: CourseDialogIslandProps) {
  const [client] = useState(createAppQueryClient);
  const language = useSyncExternalStore(subscribe, () => i18n.language, () => props.locale);
  useEffect(() => { void i18n.changeLanguage(props.locale); }, [props.locale]);
  if (language !== props.locale) return props.open && props.admitted ? props.loading : null;
  return <I18nextProvider i18n={i18n}><AuthProvider initialQueryClient={client}><FeedbackProvider><VerifiedPicker {...props} /></FeedbackProvider></AuthProvider></I18nextProvider>;
}

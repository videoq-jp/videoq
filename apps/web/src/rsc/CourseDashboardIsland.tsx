'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { AuthProvider } from '../components/auth/AuthProvider';
import { DashboardDialog } from '../components/dashboard/DashboardDialog';
import { useAuthSession } from '../lib/authSession';
import { createAppQueryClient } from '../lib/queryClient';
import { trpc } from '../lib/trpc';
import { canManageCourse } from '../application/course-access';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import type { CourseDialogIslandProps } from './course-dialog-contract';
const subscribe = (changed: () => void) => { i18n.on('languageChanged', changed); return () => { i18n.off('languageChanged', changed); }; };
function Dashboard(props: CourseDialogIslandProps) {
  const course = useQuery(trpc.courses.get.queryOptions({ id: props.courseId }, { enabled: props.open && props.admitted }));
  const permitted = !!course.data && course.data.id === props.courseId && canManageCourse(course.data);
  const admissionError = course.error?.data?.code === 'UNAUTHORIZED' || course.error?.data?.code === 'FORBIDDEN';
  const admitted = props.admitted && permitted && !admissionError;
  const denied = !!course.data && !permitted;
  useEffect(() => { if (denied || admissionError) notifySession(SESSION_CHECK_EVENT); }, [denied, admissionError]);
  if (denied || (course.isError && !course.data)) return props.open && props.admitted ? props.failure : null;
  if (!course.data) return props.open && props.admitted ? props.loading : null;
  return props.open ? <DashboardDialog courseId={props.courseId} open enabled={admitted}
    onOpenChange={open => { if (!open) props.onClose(); }} /> : null;
}
function VerifiedDashboard(props: CourseDialogIslandProps) {
  const session = useAuthSession(), owner = session.data?.user.id, verified = !session.isPending && owner === props.subject;
  useEffect(() => { if (!session.isPending && owner !== props.subject) notifySession(SESSION_CHECK_EVENT); }, [session.isPending, owner, props.subject]);
  return verified ? <Dashboard {...props} /> : props.open && props.admitted ? props.loading : null;
}
/** The complete existing analytics dashboard implementation loads only on activation. */
export default function CourseDashboardIsland(props: CourseDialogIslandProps) {
  const [client] = useState(createAppQueryClient);
  const language = useSyncExternalStore(subscribe, () => i18n.language, () => props.locale);
  useEffect(() => { void i18n.changeLanguage(props.locale); }, [props.locale]);
  if (language !== props.locale) return props.open && props.admitted ? props.loading : null;
  return <I18nextProvider i18n={i18n}><AuthProvider initialQueryClient={client}><VerifiedDashboard {...props} /></AuthProvider></I18nextProvider>;
}

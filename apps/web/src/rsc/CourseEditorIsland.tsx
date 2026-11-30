'use client';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
import { AuthProvider } from '../components/auth/AuthProvider';
import { GroupEditDialog } from '../components/video/course-detail/GroupEditDialog';
import { useVideoCourseDetailMutations } from '../hooks/useVideoCourseDetailData';
import { useAuthSession } from '../lib/authSession';
import { createAppQueryClient } from '../lib/queryClient';
import { trpc } from '../lib/trpc';
import { canManageCourse } from '../application/course-access';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import type { CourseDialogIslandProps } from './course-dialog-contract';
const subscribe = (changed: () => void) => { i18n.on('languageChanged', changed); return () => { i18n.off('languageChanged', changed); }; };
function Editor(props: CourseDialogIslandProps) {
  const course = useQuery(trpc.courses.get.queryOptions({ id: props.courseId }, { enabled: props.open && props.admitted }));
  const [draft, setDraft] = useState<{ name?: string; description?: string }>({});
  const [previousOpen, setPreviousOpen] = useState(props.open);
  if (previousOpen !== props.open) { setPreviousOpen(props.open); if (props.open) setDraft({}); }
  const permitted = !!course.data && course.data.id === props.courseId && canManageCourse(course.data);
  const current = useRef({ active: true, permitted, props });
  useLayoutEffect(() => { current.current.permitted = permitted; current.current.props = props; });
  useLayoutEffect(() => { const owner = current.current; owner.active = true; return () => { owner.active = false; }; }, []);
  const update = useVideoCourseDetailMutations({ courseId: props.courseId }).updateCourseMutation;
  const denied = !!course.data && !permitted;
  const admissionError = course.error?.data?.code === 'UNAUTHORIZED' || course.error?.data?.code === 'FORBIDDEN';
  useEffect(() => { if (denied || admissionError) notifySession(SESSION_CHECK_EVENT); }, [denied, admissionError]);
  if (denied || (course.isError && !course.data)) return props.open && props.admitted ? props.failure : null;
  if (!course.data) return props.open && props.admitted ? props.loading : null;
  const cancel = () => { if (update.isPending) return; setDraft({}); update.reset(); props.onClose(); };
  const save = async () => {
    if (!current.current.active || !current.current.permitted || !current.current.props.open || !current.current.props.admitted || update.isPending) return;
    try {
      await update.mutateAsync(draft);
      if (!current.current.active) return;
      await current.current.props.onSaved();
      if (current.current.active) { setDraft({}); current.current.props.onClose(); }
    } catch { /* The original dialog displays the mutation's error and retains the draft. */ }
  };
  return <GroupEditDialog isOpen={props.open} enabled={props.admitted && !admissionError} editedName={draft.name ?? course.data.name} editedDescription={draft.description ?? course.data.description ?? ''}
    updateError={update.error instanceof Error ? update.error.message : null} isUpdating={update.isPending}
    onOpenChange={open => { if (!open) cancel(); }} onNameChange={name => setDraft(value => ({ ...value, name }))}
    onDescriptionChange={description => setDraft(value => ({ ...value, description }))} onSave={() => { void save(); }} />;
}
function VerifiedEditor(props: CourseDialogIslandProps) {
  const session = useAuthSession(), owner = session.data?.user.id;
  useEffect(() => { if (!session.isPending && owner !== props.subject) notifySession(SESSION_CHECK_EVENT); }, [session.isPending, owner, props.subject]);
  if (session.isPending || owner !== props.subject) return props.open && props.admitted ? props.loading : null;
  return <Editor {...props} />;
}
/** Metadata and the original form are fetched only when edit is activated. */
export default function CourseEditorIsland(props: CourseDialogIslandProps) {
  const [client] = useState(createAppQueryClient);
  const language = useSyncExternalStore(subscribe, () => i18n.language, () => props.locale);
  useEffect(() => { void i18n.changeLanguage(props.locale); }, [props.locale]);
  if (language !== props.locale) return props.open && props.admitted ? props.loading : null;
  return <I18nextProvider i18n={i18n}><AuthProvider initialQueryClient={client}><VerifiedEditor {...props} /></AuthProvider></I18nextProvider>;
}

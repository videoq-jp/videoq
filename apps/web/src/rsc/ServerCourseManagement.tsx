import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { ServerCourseFeedback } from './ServerCourseFeedback';
import { ServerCourseExit } from './ServerCourseExit';
import { ServerCourseShare } from './ServerCourseShare';
import { ServerCourseParticipants } from './ServerCourseParticipants';
import { ServerCourseDashboard } from './ServerCourseDashboard';
import { ServerCourseEditor } from './ServerCourseEditor';

/** One course scope for the original masthead, every deferred dialog and video actions. */
export function ServerCourseManagement(props: { subject: string; courseId: number; locale: 'ja' | 'en'; canManage: boolean; name: string; t: TFunction; children: ReactNode }) {
  const { children, ...scope } = props;
  return <ServerCourseFeedback {...scope}><ServerCourseExit {...scope}><ServerCourseShare {...scope}>
    <ServerCourseParticipants {...scope}><ServerCourseDashboard {...scope}><ServerCourseEditor {...scope}>
      {children}
    </ServerCourseEditor></ServerCourseDashboard></ServerCourseParticipants>
  </ServerCourseShare></ServerCourseExit></ServerCourseFeedback>;
}

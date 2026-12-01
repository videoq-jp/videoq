import type { TFunction } from 'i18next';
import { ButtonView } from '../components/ui/button-view';
import { MenuList } from '../components/ui/menu-list';
import { MoreHorizontal } from '../components/video/CourseIcons';
import { ViewerActionsMenuController } from '../components/video/ViewerActionsMenuController';
import { ServerCourseShareMenuItem } from './ServerCourseShare';
import { ServerCourseParticipantsMenuItem } from './ServerCourseParticipants';
import { ServerCourseDashboardMenuItem } from './ServerCourseDashboard';
import { ServerCourseEditMenuItem } from './ServerCourseEditor';
import { ServerCourseDeleteMenuItem, ServerCourseLeaveButton } from './ServerCourseExit';

/** Original action order and presentation; every item uses its scoped deferred controller. */
export function ServerCourseActions({ canManage, t }: { canManage: boolean; t: TFunction }) {
  if (!canManage) return <ServerCourseLeaveButton t={t} />;
  return <ViewerActionsMenuController template={<ButtonView type="button" variant="outline" size="sm" aria-label={t('videos.courseDetail.manage')} className="min-h-11 min-w-11 px-3">
    <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
  </ButtonView>}><MenuList>
    <ServerCourseShareMenuItem t={t} /><ServerCourseParticipantsMenuItem t={t} /><ServerCourseDashboardMenuItem t={t} />
    <ServerCourseEditMenuItem t={t} /><ServerCourseDeleteMenuItem t={t} />
  </MenuList></ViewerActionsMenuController>;
}

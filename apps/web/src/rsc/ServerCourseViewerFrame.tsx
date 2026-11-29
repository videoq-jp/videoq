import type { TFunction } from 'i18next';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ButtonView } from '../components/ui/button-view';
import { ViewerPlayerFrameView } from '../components/video/ViewerPlayerFrameView';
import { CoursePlayerPanelView } from '../components/video/CoursePlayerPanelView';
import { serverViewerTabs } from './server-viewer-tabs';
import { CourseHeadingSlot, CourseMediaSlot } from './CourseSelection';
import { CourseViewerToggle, CourseViewerViewport } from './CourseViewer';

/** All presentation, translations and icon factories stay on the Server. */
export function ServerCourseViewerFrame({ t }: { t: TFunction }) {
  const toggle = (expanded: boolean) => <ButtonView type="button" variant="text" size="xs" className="min-h-11 shrink-0 px-2 lg:hidden">
    {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
    {t(expanded ? 'videos.shared.hidePlayer' : 'videos.shared.showPlayer')}
  </ButtonView>;
  return <ViewerPlayerFrameView
    viewport={<CourseViewerViewport><CoursePlayerPanelView><CourseMediaSlot /></CoursePlayerPanelView></CourseViewerViewport>}
    heading={<CourseHeadingSlot />}
    toggle={<CourseViewerToggle expanded={toggle(true)} collapsed={toggle(false)} />} />;
}

/** Prepared variants retain the exact legacy tab DOM; Client only binds events/IDs. */
export function serverCourseViewerTabs(t: TFunction) {
  const label = t('videos.shared.tabs.label');
  return { desktop: serverViewerTabs(t, ['videos', 'assistant'], label), mobile: serverViewerTabs(t, ['assistant', 'videos', 'details'], label) };
}

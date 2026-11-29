'use client';
import { Children, cloneElement, createContext, Suspense, useContext, useId, useSyncExternalStore, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import { useCourseViewerLayout } from '../hooks/useCourseViewerLayout';
import { nextViewerTab, type PanelTab } from '../lib/video/viewer-tabs';
import { preparedElement } from './prepared-element';

type Layout = ReturnType<typeof useCourseViewerLayout> & { playerId: string };
export type PreparedViewerTabs = Partial<Record<PanelTab, ReactNode>>;
const ViewerContext = createContext<Layout | null>(null);
function subscribeWidth(changed: () => void) { window.addEventListener('resize', changed); return () => window.removeEventListener('resize', changed); }
export function useCourseViewer() {
  const viewer = useContext(ViewerContext);
  if (!viewer) throw new Error('Missing course viewer');
  return viewer;
}

export function CourseViewer({ children }: { children: ReactNode }) {
  const isMobile = useSyncExternalStore(subscribeWidth, () => window.innerWidth < 1024, () => false);
  const layout = useCourseViewerLayout(isMobile);
  const playerId = useId();
  return <ViewerContext value={{ ...layout, playerId }}>{children}</ViewerContext>;
}
export function CourseViewerRoot({ template }: { template: ReactNode }) {
  const { pageRef, viewportHeight } = useCourseViewer();
  const element = preparedElement<ComponentProps<'div'>>(template);
  return cloneElement(element, { ref: pageRef, style: { ...element.props.style, height: viewportHeight } });
}
export function CourseViewerPlayer({ template }: { template: ReactNode }) {
  const { playerRef } = useCourseViewer();
  return cloneElement(preparedElement<ComponentProps<'div'>>(template), { ref: playerRef });
}
export function CourseViewerViewport({ children }: { children: ReactNode }) {
  const { playerExpanded, playerId } = useCourseViewer();
  return <div id={playerId} className={playerExpanded ? '' : 'hidden lg:block'}>{children}</div>;
}
export function CourseViewerToggle({ expanded, collapsed }: { expanded: ReactNode; collapsed: ReactNode }) {
  const { playerExpanded, setPlayerExpanded, playerId } = useCourseViewer();
  return <Suspense fallback={null}><PreparedViewerToggle template={playerExpanded ? expanded : collapsed}
    expanded={playerExpanded} controls={playerId} toggle={() => setPlayerExpanded(!playerExpanded)} /></Suspense>;
}
function PreparedViewerToggle({ template, expanded, controls, toggle }: { template: ReactNode; expanded: boolean; controls: string; toggle: () => void }) {
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { 'aria-expanded': expanded, 'aria-controls': controls, onClick: toggle });
}
export function CourseViewerDesktopDetails({ children }: { children: ReactNode }) {
  return useCourseViewer().isMobile ? null : children;
}
export function CourseViewerPanel({ tab, template }: { tab: PanelTab; template: ReactNode }) {
  const viewer = useCourseViewer();
  if (tab === 'details' && !viewer.isMobile) return null;
  return cloneElement(preparedElement<ComponentProps<'div'>>(template), viewer.panelProps(tab));
}
export function CourseViewerTabs({ desktop, mobile }: { desktop: PreparedViewerTabs; mobile: PreparedViewerTabs }) {
  const viewer = useCourseViewer();
  return <Suspense fallback={null}><PreparedCourseViewerTabs template={(viewer.isMobile ? mobile : desktop)[viewer.activeTab]} /></Suspense>;
}
function PreparedCourseViewerTabs({ template }: { template: ReactNode }) {
  const { panelTabs, activeTab, panelId, setPanelTab } = useCourseViewer();
  const keyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const next = nextViewerTab(panelTabs, activeTab, event.key);
    if (!next) return;
    event.preventDefault(); setPanelTab(next); document.getElementById(`${panelId}-tab-${next}`)?.focus();
  };
  const list = preparedElement<ComponentProps<'div'>>(template);
  const buttons = Children.toArray(list.props.children);
  if (buttons.length !== panelTabs.length) throw new Error('Prepared course tabs do not match viewport');
  return cloneElement(list, { children: buttons.map((button, index) => {
    const tab = panelTabs[index];
    return cloneElement(preparedElement<ComponentProps<'button'>>(button), { key: tab, id: `${panelId}-tab-${tab}`, 'aria-controls': `${panelId}-panel-${tab}`, onClick: () => setPanelTab(tab), onKeyDown: keyDown });
  }) });
}

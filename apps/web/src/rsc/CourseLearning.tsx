'use client';
import { Component, cloneElement, createContext, lazy, Suspense, useContext, useId, useState, type ComponentProps, type ReactNode, type LazyExoticComponent } from 'react';
import { useCourseSelection } from './PreparedCourseSelection';
import { useCourseViewer } from './CourseViewer';
import { PreparedTabs } from './PreparedTabs';
import { preparedElement } from './prepared-element';
import { loadCourseQa } from './course-qa-loader';
import type { PreparedViewerTabs } from './CourseViewer';
import type { PanelTab } from '../lib/video/viewer-tabs';

type Props = { subject: string; courseId: number; locale: 'ja' | 'en'; tabs: PreparedViewerTabs; loading: ReactNode; failure: ReactNode; children: ReactNode };
type State = { tab: 'overview' | 'qa'; requested: boolean; generation: number; Qa: LazyExoticComponent<Awaited<ReturnType<typeof loadCourseQa>>['default']> };
const LearningContext = createContext<(Props & State & { id: string; select: (tab: PanelTab) => void; retryQa: () => void }) | null>(null);
function useLearning() { const state = useContext(LearningContext); if (!state) throw new Error('Missing course learning details'); return state; }
class QaFailure extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export function CourseLearning(props: Props) {
  return <CourseLearningState key={JSON.stringify([props.subject, props.courseId, props.locale])} {...props} />;
}
function CourseLearningState(props: Props) {
  const selection = useCourseSelection();
  const id = useId();
  const [state, setState] = useState<State>(() => ({ tab: 'overview', requested: false, generation: 0, Qa: lazy(loadCourseQa) }));
  const select = (tab: PanelTab) => {
    if (!selection.enabled || (tab !== 'overview' && tab !== 'qa')) return;
    setState(current => ({ ...current, tab, requested: current.requested || tab === 'qa' }));
  };
  const retryQa = () => { if (selection.enabled) setState(current => ({ ...current, generation: current.generation + 1, Qa: lazy(loadCourseQa) })); };
  return <LearningContext value={{ ...props, ...state, id, select, retryQa }}>{props.children}</LearningContext>;
}
export function CourseLearningTabs() {
  const state = useLearning();
  return <Suspense fallback={null}><PreparedTabs template={state.tabs[state.tab]} tabs={['overview', 'qa']} activeTab={state.tab} idPrefix={state.id} onChange={state.select} /></Suspense>;
}
export function CourseLearningPanel({ tab, template }: { tab: 'overview' | 'qa'; template: ReactNode }) {
  const state = useLearning(), selection = useCourseSelection();
  return cloneElement(preparedElement<ComponentProps<'div'>>(template), { id: `${state.id}-panel-${tab}`, role: 'tabpanel', 'aria-labelledby': `${state.id}-tab-${tab}`, hidden: state.tab !== tab, inert: !selection.enabled ? true : undefined });
}
export function CourseLearningQa() {
  const state = useLearning(), selection = useCourseSelection(), viewer = useCourseViewer();
  if (!state.requested) return null;
  const Qa = state.Qa;
  return <QaFailure key={state.generation} fallback={state.failure}><Suspense fallback={state.loading}>
    <Qa subject={state.subject} courseId={state.courseId} locale={state.locale} active={state.tab === 'qa'} admitted={selection.enabled}
      videoId={selection.selectedId ?? undefined} videoTitle={selection.title} onVideoPlay={(id, time) => { selection.playFromTime(id, time); viewer.revealPlayer(); }} />
  </Suspense></QaFailure>;
}
export function CourseLearningRetry({ template }: { template: ReactNode }) {
  const state = useLearning(), selection = useCourseSelection();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { disabled: !selection.enabled, onClick: state.retryQa });
}

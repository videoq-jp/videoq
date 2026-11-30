'use client';
import { Component, cloneElement, createContext, lazy, Suspense, useContext, useId, useState, type ComponentProps, type ReactNode, type LazyExoticComponent } from 'react';
import { useCourseSelection } from './PreparedCourseSelection';
import { useCourseViewer } from './CourseViewer';
import { PreparedTabs } from './PreparedTabs';
import { preparedElement } from './prepared-element';
import { loadSharedCourseInteraction } from './shared-course-interaction-loader';
import type { SharedCourseScope } from './shared-course-admission';
import type { PreparedViewerTabs } from './CourseViewer';
import type { PanelTab } from '../lib/video/viewer-tabs';

type Props = SharedCourseScope & { snapshot: string; action: string; tabs: PreparedViewerTabs; loading: ReactNode; failure: ReactNode; retry: ReactNode; children: ReactNode };
type State = { tab: 'overview' | 'qa'; requested: boolean; generation: number; Island: LazyExoticComponent<Awaited<ReturnType<typeof loadSharedCourseInteraction>>['default']> };
const Context = createContext<(Props & State & { id: string; select: (tab: PanelTab) => void; retryLoad: () => void }) | null>(null);
function useLearning() { const state = useContext(Context); if (!state) throw new Error('Missing shared course learning'); return state; }
class LoadFailure extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }; static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export function SharedCourseLearning(props: Props) { return <ScopedLearning key={JSON.stringify([props.slug, props.courseId, props.locale])} {...props} />; }
function ScopedLearning(props: Props) {
  const selection = useCourseSelection(), id = useId();
  const [state, setState] = useState<State>(() => ({ tab: 'overview', requested: false, generation: 0, Island: lazy(loadSharedCourseInteraction) }));
  const select = (tab: PanelTab) => { if (selection.enabled && (tab === 'overview' || tab === 'qa')) setState(current => ({ ...current, tab, requested: current.requested || tab === 'qa' })); };
  const retryLoad = () => { if (selection.enabled) setState(current => ({ ...current, generation: current.generation + 1, Island: lazy(loadSharedCourseInteraction) })); };
  return <Context value={{ ...props, ...state, id, select, retryLoad }}>{props.children}</Context>;
}
export function SharedCourseLearningTabs() {
  const state = useLearning(); return <Suspense fallback={null}><PreparedTabs template={state.tabs[state.tab]} tabs={['overview', 'qa']} activeTab={state.tab} idPrefix={state.id} onChange={state.select} /></Suspense>;
}
export function SharedCourseLearningPanel({ tab, template }: { tab: 'overview' | 'qa'; template: ReactNode }) {
  const state = useLearning(), selection = useCourseSelection(); return cloneElement(preparedElement<ComponentProps<'div'>>(template), { id: `${state.id}-panel-${tab}`, role: 'tabpanel', 'aria-labelledby': `${state.id}-tab-${tab}`, hidden: state.tab !== tab, inert: !selection.enabled ? true : undefined });
}
export function SharedCourseLearningQa() {
  const state = useLearning(), selection = useCourseSelection(), viewer = useCourseViewer();
  if (!state.requested) return null;
  const Island = state.Island;
  return <LoadFailure key={state.generation} fallback={<>{state.failure}<SharedCourseLearningRetry /></>}><Suspense fallback={state.loading}>
    <Island slug={state.slug} courseId={state.courseId} locale={state.locale} snapshot={state.snapshot} action={state.action} kind="qa" active={state.tab === 'qa'}
      videoId={selection.selectedId ?? undefined} videoTitle={selection.title} loading={state.loading} failure={state.failure} retry={state.retry}
      onComposerFocus={viewer.onComposerFocus} onVideoPlay={(id, time) => { if (selection.enabled) { selection.playFromTime(id, time); viewer.revealPlayer(); } }} />
  </Suspense></LoadFailure>;
}
function SharedCourseLearningRetry() {
  const state = useLearning(); return cloneElement(preparedElement<ComponentProps<'button'>>(state.retry), { onClick: state.retryLoad });
}

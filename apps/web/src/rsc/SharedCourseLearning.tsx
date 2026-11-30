'use client';
import { Component, cloneElement, createContext, lazy, Suspense, useContext, useId, useState, type ComponentProps, type ReactNode, type LazyExoticComponent } from 'react';
import { useCourseSelection } from './PreparedCourseSelection';
import { PreparedTabs } from './PreparedTabs';
import { preparedElement } from './prepared-element';
import { loadSharedCourseInteraction } from './shared-course-interaction-loader';
import type { SharedCourseScope } from './shared-course-admission';
import type { PreparedViewerTabs } from './CourseViewer';
import type { PanelTab } from '../lib/video/viewer-tabs';
import type { SharedQaOutput } from './shared-qa-presentation-contract';

type Props = SharedCourseScope & { snapshot: string; action: string; tabs: PreparedViewerTabs; loading: ReactNode; failure: ReactNode; retry: ReactNode; children: ReactNode };
const loadQa = () => loadSharedCourseInteraction().then(module => ({ default: module.PersistentSharedQa }));
type State = { tab: 'overview' | 'qa'; requested: boolean; failed: boolean; generation: number; Island: LazyExoticComponent<Awaited<ReturnType<typeof loadQa>>['default']> };
const Context = createContext<(Props & State & { output: SharedQaOutput | null; id: string; select: (tab: PanelTab) => void; retryLoad: () => void }) | null>(null);
function useLearning() { const state = useContext(Context); if (!state) throw new Error('Missing shared course learning'); return state; }
class LoadFailure extends Component<{ onFailure: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }; static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}
export function SharedCourseLearning(props: Props) { return <ScopedLearning key={JSON.stringify([props.slug, props.courseId, props.locale])} {...props} />; }
function ScopedLearning(props: Props) {
  const selection = useCourseSelection(), id = useId();
  const [state, setState] = useState<State>(() => ({ tab: 'overview', requested: false, failed: false, generation: 0, Island: lazy(loadQa) }));
  const [output, setOutput] = useState<SharedQaOutput | null>(null);
  const select = (tab: PanelTab) => { if (selection.enabled && (tab === 'overview' || tab === 'qa')) setState(current => ({ ...current, tab, requested: current.requested || tab === 'qa' })); };
  const retryLoad = () => { if (selection.enabled) setState(current => ({ ...current, failed: false, generation: current.generation + 1, Island: lazy(loadQa) })); };
  const Island = state.Island;
  return <Context value={{ ...props, ...state, output, id, select, retryLoad }}>{props.children}
    {state.requested && <LoadFailure key={state.generation} onFailure={() => setState(current => ({ ...current, failed: true }))}><Suspense fallback={null}>
      <Island slug={props.slug} courseId={props.courseId} locale={props.locale} snapshot={props.snapshot} action={props.action}
        loading={props.loading} failure={props.failure} retry={props.retry} active={state.tab === 'qa'} qaOutput={setOutput} />
    </Suspense></LoadFailure>}
  </Context>;
}
export function SharedCourseLearningTabs() {
  const state = useLearning(); return <Suspense fallback={null}><PreparedTabs template={state.tabs[state.tab]} tabs={['overview', 'qa']} activeTab={state.tab} idPrefix={state.id} onChange={state.select} /></Suspense>;
}
export function SharedCourseLearningPanel({ tab, template }: { tab: 'overview' | 'qa'; template: ReactNode }) {
  const state = useLearning(), selection = useCourseSelection(); return cloneElement(preparedElement<ComponentProps<'div'>>(template), { id: `${state.id}-panel-${tab}`, role: 'tabpanel', 'aria-labelledby': `${state.id}-tab-${tab}`, hidden: state.tab !== tab, inert: !selection.enabled ? true : undefined });
}
export function SharedCourseLearningQa() {
  const state = useLearning(), selection = useCourseSelection();
  if (!state.requested) return null;
  if (!selection.enabled) return state.loading;
  if (state.failed) return <>{state.failure}<SharedCourseLearningRetry /></>;
  return state.output?.current() ? state.output.view : state.loading;
}
function SharedCourseLearningRetry() {
  const state = useLearning(); return cloneElement(preparedElement<ComponentProps<'button'>>(state.retry), { onClick: state.retryLoad });
}

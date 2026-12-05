'use client';
import { Component, Suspense, cloneElement, createContext, lazy, useContext, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { preparedElement } from './prepared-element';
import { useRevalidator } from 'react-router';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import { BrowseLoadingStatus } from '../components/video/BrowseProgress';
const Dialog = lazy(() => import('./CourseCreateDialog'));
class LoadFailure extends Component<{ failureLabel: string; retryLabel: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <div role="alert"><p>{this.props.failureLabel}</p><button type="button" onClick={() => location.reload()}>{this.props.retryLabel}</button></div> : this.props.children;
  }
}
const CreateContext = createContext<{ open: (trigger: HTMLButtonElement) => void; panel: ReactNode } | null>(null);
export function CourseCreate({ locale, loadingLabel, failureLabel, retryLabel, children, slotted = false }: {
  locale: 'ja' | 'en'; loadingLabel: string; failureLabel: string; retryLabel: string; children: ReactNode; slotted?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { revalidate } = useRevalidator();
  const close = () => {
    setOpen(false);
    if (!slotted || document.activeElement === document.body) trigger.current?.focus();
    void revalidate();
  };
  const panel = open ? <LoadFailure failureLabel={failureLabel} retryLabel={retryLabel}><Suspense fallback={<BrowseLoadingStatus label={loadingLabel} />}><Dialog locale={locale} loadingLabel={loadingLabel} onClose={close} /></Suspense></LoadFailure> : null;
  return <CreateContext value={{ panel, open: button => {
    trigger.current = button;
    // The persistent root hides the old owner's content before the lazy island appears.
    notifySession(SESSION_CHECK_EVENT);
    setOpen(true);
  } }}>
    {children}
    {!slotted && panel}
  </CreateContext>;
}
export function CourseCreateButton({ children }: { children: ReactElement<ComponentProps<'button'>> }) {
  const controls = useContext(CreateContext);
  if (!controls) throw new Error('Missing course create controls');
  return cloneElement(preparedElement<ComponentProps<'button'>>(children), { 'data-course-action': 'create', onClick: event => controls.open(event.currentTarget) } as ComponentProps<'button'>);
}
export function CourseFormSlot() { return useContext(CreateContext)?.panel ?? null; }

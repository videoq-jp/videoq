'use client';
import { Component, Suspense, cloneElement, createContext, lazy, useContext, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { preparedElement } from './prepared-element';
import { useRevalidator } from 'react-router';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
const Dialog = lazy(() => import('./CourseCreateDialog'));
class LoadFailure extends Component<{ failureLabel: string; retryLabel: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <div role="alert"><p>{this.props.failureLabel}</p><button type="button" onClick={() => location.reload()}>{this.props.retryLabel}</button></div> : this.props.children;
  }
}
const CreateContext = createContext<((trigger: HTMLButtonElement) => void) | null>(null);
export function CourseCreate({ locale, loadingLabel, failureLabel, retryLabel, children }: {
  locale: 'ja' | 'en'; loadingLabel: string; failureLabel: string; retryLabel: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { revalidate } = useRevalidator();
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
    void revalidate();
  };
  return <CreateContext value={button => {
    trigger.current = button;
    // The persistent root hides the old owner's content before the lazy island appears.
    notifySession(SESSION_CHECK_EVENT);
    setOpen(true);
  }}>
    {children}
    {open && <LoadFailure failureLabel={failureLabel} retryLabel={retryLabel}><Suspense fallback={<p role="status">{loadingLabel}</p>}><Dialog locale={locale} loadingLabel={loadingLabel} onClose={close} /></Suspense></LoadFailure>}
  </CreateContext>;
}
export function CourseCreateButton({ children }: { children: ReactElement<ComponentProps<'button'>> }) {
  const open = useContext(CreateContext);
  if (!open) throw new Error('Missing course create controls');
  return cloneElement(preparedElement<ComponentProps<'button'>>(children), { onClick: event => open(event.currentTarget) });
}

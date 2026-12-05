'use client';
import { Component, Suspense, lazy, createContext, useContext, useState, useSyncExternalStore, useLayoutEffect, useRef, type ReactNode, cloneElement, type ReactElement, type ComponentProps } from 'react';
import { useRevalidator, useSearchParams } from 'react-router';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import { BrowseLoadingStatus } from '../components/video/BrowseProgress';
const Dialogs = lazy(() => import('./LibraryDialogs'));
const subscribe = () => () => {};
const browserSnapshot = () => true;
const serverSnapshot = () => false;

class DialogFailure extends Component<{ label: string; retry: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <div role="alert"><p>{this.props.label}</p><button type="button" onClick={() => { location.reload(); }}>{this.props.retry}</button></div> : this.props.children; }
}
type DialogKind = 'upload' | 'tags';
type Labels = { upload: string; tags: string; loading: string; failure: string; retry: string };
const ActionsContext = createContext<{ open: (kind: DialogKind, trigger: HTMLButtonElement) => void; labels: Labels; panel: ReactNode } | null>(null);
export function LibraryDialogsProvider({ locale, labels, children, slotted = false }: { locale: 'ja' | 'en'; labels: Labels; children: ReactNode; slotted?: boolean }) {
  const hydrated = useSyncExternalStore(subscribe, browserSnapshot, serverSnapshot);
  const [dialog, setDialog] = useState<'upload' | 'tags' | null>(null);
  const [search, setSearch] = useSearchParams();
  const { revalidate } = useRevalidator();
  const trigger = useRef<HTMLButtonElement | null>(null);
  const fallbackTrigger = useRef<HTMLDivElement>(null);
  const previousDialog = useRef<'upload' | 'tags' | null>(null);
  const fromUrl = search.get('upload') === 'true';
  const active = dialog ?? (fromUrl ? 'upload' : null);
  useLayoutEffect(() => {
    if (active) {
      if (previousDialog.current !== active) notifySession(SESSION_CHECK_EVENT);
      previousDialog.current = active; return;
    }
    if (previousDialog.current) {
      if (!slotted || document.activeElement === document.body) {
        (trigger.current ?? fallbackTrigger.current?.querySelector<HTMLButtonElement>('[data-library-action="upload"]'))?.focus();
      }
      previousDialog.current = null;
    }
  }, [active, slotted]);
  const open = (kind: DialogKind, button: HTMLButtonElement) => {
    // The layout effect also covers direct upload URLs before revealing an island.
    trigger.current = button;
    setDialog(kind);
  };
  const close = () => {
    setDialog(null);
    if (fromUrl) { const next = new URLSearchParams(search); next.delete('upload'); setSearch(next, { replace: true }); }
    else void revalidate();
  };
  const panel = active && hydrated ? <DialogFailure label={labels.failure} retry={labels.retry}><Suspense fallback={<BrowseLoadingStatus label={labels.loading} />}><Dialogs kind={active} locale={locale} onClose={close} /></Suspense></DialogFailure> : null;
  return <ActionsContext value={{ open, labels, panel }}><div ref={fallbackTrigger} className="contents">
    {children}
    {!slotted && panel}
  </div></ActionsContext>;
}

export function LibraryFormSlot() { return useContext(ActionsContext)?.panel ?? null; }

export function LibraryActionButton({ kind, children }: { kind: DialogKind; children: ReactElement<ComponentProps<'button'>> }) {
  const actions = useContext(ActionsContext);
  if (!actions) throw new Error('Missing library actions');
  return cloneElement(children, { 'data-library-action': kind, onClick: event => actions.open(kind, event.currentTarget) } as ComponentProps<'button'>);
}

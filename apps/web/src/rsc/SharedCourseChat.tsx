'use client';
import { Component, cloneElement, createContext, lazy, Suspense, useCallback, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { useSharedCourseAdmission, type SharedCourseScope } from './shared-course-admission';
import { useCourseChatViewer } from './course-chat-viewer-context';
import { preparedElement } from './prepared-element';
import { loadSharedCourseInteraction } from './shared-course-interaction-loader';
import { isStoredConversations } from '../application/conversation-metadata';

function subscribeStorage(changed: () => void) { window.addEventListener('storage', changed); return () => window.removeEventListener('storage', changed); }
/** Storage is only a loading hint. The verified island chooses the current owner's key. */
function hasSavedConversation(courseId: number, slug: string) {
  try {
    const prefix = 'videoq:conversations:v2:';
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index); if (!key?.startsWith(prefix)) continue;
      try {
        const scope: unknown = JSON.parse(key.slice(prefix.length));
        if (Array.isArray(scope) && scope.length === 3 && typeof scope[0] === 'string' && scope[1] === courseId && scope[2] === slug) {
          const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
          if (isStoredConversations(stored) && stored.selected.restore) return true;
        }
      } catch { /* Ignore corrupt persisted metadata. */ }
    }
  } catch { /* Storage unavailable: explicit interaction still works. */ }
  return false;
}

type Props = SharedCourseScope & { snapshot: string; action: string; initial: ReactNode; failure: ReactNode; retry: ReactNode };
type Controls = { draft: string; enabled: boolean; sending: boolean; activate: () => void; send: () => void; change: (value: string) => void; inputRef: (node: HTMLInputElement | null) => void; focus: () => void; blur: (target: EventTarget | null) => void };
const Context = createContext<Controls | null>(null);
function useChat() { const controls = useContext(Context); if (!controls) throw new Error('Missing shared prepared chat'); return controls; }
class LoadFailure extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
/** Prepared greeting/composer remain Server elements; heavy code waits for intent. */
export function SharedCourseChat(props: Props) {
  return <ScopedChat key={JSON.stringify([props.slug, props.courseId, props.locale])} {...props} />;
}
function ScopedChat(props: Props) {
  const enabled = useSharedCourseAdmission(props.slug, props.courseId, props.locale), viewer = useCourseChatViewer();
  const [draft, change] = useState(''), [send, setSend] = useState<{ id: string; question: string } | undefined>();
  const [owner, setOwner] = useState<{ known: boolean; subject: string | null }>({ known: false, subject: null });
  const ownerChanged = useCallback((subject: string | null) => {
    setOwner(previous => {
      if (previous.known && previous.subject === subject) return previous;
      return { known: true, subject };
    });
  }, []);
  // Reset prepared payloads during render before a new owner can receive them.
  const [seenOwner, setSeenOwner] = useState(owner);
  if (seenOwner !== owner) {
    setSeenOwner(owner);
    if (seenOwner.known) { change(''); setSend(undefined); }
  }
  const pendingSend = useRef(false);
  useLayoutEffect(() => { pendingSend.current = !!send; }, [send]);
  const accept = useCallback((id: string) => { setSend(current => current?.id === id ? undefined : current); pendingSend.current = false; }, []);
  const focusState = useRef({ enabled, focused: false, input: null as HTMLInputElement | null, start: null as number | null, end: null as number | null, direction: null as 'forward' | 'backward' | 'none' | null });
  useLayoutEffect(() => { focusState.current.enabled = enabled; if (!enabled) focusState.current.focused = false; }, [enabled]);
  const inputRef = useCallback((input: HTMLInputElement | null) => {
    const state = focusState.current;
    if (!input) { if (state.input) { state.start = state.input.selectionStart; state.end = state.input.selectionEnd; state.direction = state.input.selectionDirection; } state.input = null; return; }
    state.input = input;
    if (state.focused && state.enabled && (document.activeElement === document.body || !document.activeElement?.isConnected)) {
      input.focus(); if (state.start !== null && state.end !== null) input.setSelectionRange(state.start, state.end, state.direction ?? undefined);
    }
  }, []);
  const [load, setLoad] = useState(() => ({ requested: false, generation: 0, Island: lazy(loadSharedCourseInteraction) }));
  const restore = useSyncExternalStore(subscribeStorage, () => hasSavedConversation(props.courseId, props.slug), () => false);
  if (enabled && restore && !load.requested) setLoad(current => ({ ...current, requested: true }));
  const activate = () => { if (enabled) setLoad(current => current.requested ? current : { ...current, requested: true }); };
  const retry = () => { if (enabled) setLoad(current => ({ requested: true, generation: current.generation + 1, Island: lazy(loadSharedCourseInteraction) })); };
  const submit = () => { if (!enabled || !draft.trim() || pendingSend.current) return; pendingSend.current = true; setSend({ id: crypto.randomUUID(), question: draft }); activate(); };
  const Island = load.Island;
  return <Context value={{ draft, enabled, sending: !!send, change, activate, send: submit, inputRef,
    focus: () => { if (enabled) { focusState.current.focused = true; viewer?.onComposerFocus(); activate(); } },
    blur: target => { if (target) focusState.current.focused = false; } }}>
    {load.requested ? <LoadFailure key={load.generation} fallback={<>{props.initial}{props.failure}<SharedChatRetry template={props.retry} retry={retry} /></>}>
      <Suspense fallback={props.initial}><Island {...props} kind="chat" active loading={props.initial} onOwnerChange={ownerChanged}
        handoff={owner.known ? { subject: owner.subject, input: draft, send } : undefined} onInitialSendAccepted={accept} onComposerMount={inputRef}
        onComposerFocus={viewer?.onComposerFocus ?? (() => {})} onVideoPlay={viewer?.onVideoPlay ?? (() => {})} /></Suspense>
    </LoadFailure> : props.initial}
  </Context>;
}
export function SharedCourseChatInput({ template }: { template: ReactNode }) {
  const controls = useChat();
  return cloneElement(preparedElement<ComponentProps<'input'>>(template), { ref: controls.inputRef, value: controls.draft, disabled: !controls.enabled || controls.sending,
    onFocus: controls.focus, onBlur: event => controls.blur(event.relatedTarget),
    onChange: event => { if (controls.enabled) { controls.change(event.currentTarget.value); controls.activate(); } },
    onKeyDown: event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); controls.send(); } },
  });
}
export function SharedCourseChatSend({ template }: { template: ReactNode }) {
  const controls = useChat(); return cloneElement(preparedElement<ComponentProps<'button'>>(template), { disabled: !controls.enabled || controls.sending || !controls.draft.trim(), onClick: controls.send });
}
function SharedChatRetry({ template, retry }: { template: ReactNode; retry: () => void }) {
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { onClick: retry });
}

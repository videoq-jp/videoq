'use client';
import { conversationStorageKey, restoreConversationSelection } from '../application/conversation-selection';
import { Component, cloneElement, createContext, lazy, Suspense, useContext, useState, useCallback, useLayoutEffect, useRef, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { useCourseChatViewer } from './course-chat-viewer-context';
import { useSessionAdmission } from './session-admission';
import { preparedElement } from './prepared-element';
import { loadCourseChat } from './course-chat-loader';
import type { CourseChatIslandProps } from './course-chat-contract';

type Props = Omit<CourseChatIslandProps, 'admitted' | 'initialInput' | 'onComposerMount' | 'initialSend' | 'onInitialSendAccepted' | 'initialTab' | 'onVideoPlay' | 'onComposerFocus'> & Partial<Pick<CourseChatIslandProps, 'onVideoPlay' | 'onComposerFocus'>> & { initial: ReactNode };
type Control = { draft: string; admitted: boolean; activate: () => void; change: (value: string) => void; retry: () => void; inputRef: (node: HTMLInputElement | null) => void; focused: () => void; blurred: (related: EventTarget | null) => void; send: () => void; sending: boolean; tab: (tab: 'chat' | 'history') => void };
function subscribeSelection(changed: () => void) { window.addEventListener('storage', changed); return () => window.removeEventListener('storage', changed); }
const Context = createContext<Control | null>(null);
function useChat() { const value = useContext(Context); if (!value) throw new Error('Missing prepared course chat'); return value; }
class ChatFailure extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
/** Initial presentation is prepared by the Server; full chat imports only after activation. */
export function CourseChat(props: Props) {
  return <ScopedChat key={JSON.stringify([props.subject, props.courseId, props.locale, props.canManage])} {...props} />;
}
function ScopedChat(props: Props) {
  const admitted = useSessionAdmission(props.subject);
  const viewer = useCourseChatViewer();
  const [draft, change] = useState('');
  const [initialTab, setInitialTab] = useState<'chat' | 'history'>('chat');
  const [initialSend, setInitialSend] = useState<{ id: string; question: string } | undefined>();
  const pendingSend = useRef(false);
  const acceptSend = useCallback((id: string) => { setInitialSend(current => current?.id === id ? undefined : current); pendingSend.current = false; }, []);
  const handoff = useRef({ admitted, focused: false, input: null as HTMLInputElement | null, start: null as number | null, end: null as number | null, direction: null as 'forward' | 'backward' | 'none' | null });
  useLayoutEffect(() => { handoff.current.admitted = admitted; if (!admitted) handoff.current.focused = false; }, [admitted]);
  const inputRef = useCallback((input: HTMLInputElement | null) => {
    const state = handoff.current;
    if (!input) {
      if (state.input) { state.start = state.input.selectionStart; state.end = state.input.selectionEnd; state.direction = state.input.selectionDirection; }
      state.input = null; return;
    }
    state.input = input;
    if (state.focused && state.admitted && (document.activeElement === document.body || document.activeElement === input || !document.activeElement?.isConnected)) {
      input.focus();
      if (state.start !== null && state.end !== null) input.setSelectionRange(state.start, state.end, state.direction ?? undefined);
    }
  }, []);
  const focused = () => {
    if (!admitted) return;
    handoff.current.focused = true;
    (props.onComposerFocus ?? viewer?.onComposerFocus)?.();
  };
  const blurred = (related: EventTarget | null) => { if (related) handoff.current.focused = false; };
  const [state, setState] = useState(() => ({ requested: false, generation: 0, Island: lazy(loadCourseChat) }));
  const savedSelection = useSyncExternalStore(subscribeSelection, () => {
    try { return localStorage.getItem(conversationStorageKey(props.subject, props.courseId)); }
    catch { return null; }
  }, () => null);
  let restore = false;
  try { restore = restoreConversationSelection(JSON.parse(savedSelection ?? 'null'), () => '').selected.restore; } catch { /* Ignore corrupt persisted metadata. */ }
  if (admitted && restore && !state.requested) setState(current => ({ ...current, requested: true }));
  const activate = () => { if (admitted) setState(current => current.requested ? current : { ...current, requested: true }); };
  const retry = () => { if (admitted) setState(current => ({ requested: true, generation: current.generation + 1, Island: lazy(loadCourseChat) })); };
  const send = () => {
    if (!admitted || !draft.trim() || pendingSend.current) return;
    pendingSend.current = true; setInitialSend({ id: crypto.randomUUID(), question: draft }); activate();
  };
  const Island = state.Island;
  return <Context value={{ draft, admitted, change, activate, retry, inputRef, focused, blurred, send, sending: !!initialSend, tab: tab => { if (admitted && (tab !== 'history' || props.canManage)) { setInitialTab(tab); activate(); } } }}>
    {state.requested ? <ChatFailure key={state.generation} fallback={<>{props.initial}{props.failure}</>}>
      <Suspense fallback={props.initial}><Island {...props} onVideoPlay={props.onVideoPlay ?? viewer?.onVideoPlay ?? (() => {})} onComposerFocus={props.onComposerFocus ?? viewer?.onComposerFocus ?? (() => {})} admitted={admitted} initialInput={draft} initialTab={initialTab} initialSend={initialSend} onInitialSendAccepted={acceptSend} onComposerMount={inputRef} loading={props.initial} /></Suspense>
    </ChatFailure> : props.initial}
  </Context>;
}
export function CourseChatInput({ template }: { template: ReactNode }) {
  const chat = useChat();
  return cloneElement(preparedElement<ComponentProps<'input'>>(template), {
    ref: chat.inputRef, value: chat.draft, disabled: !chat.admitted || chat.sending,
    onFocus: () => { chat.focused(); chat.activate(); },
    onBlur: event => { chat.blurred(event.relatedTarget); },
    onKeyDown: event => {
      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); chat.send(); }
    },
    onChange: event => { if (chat.admitted) { chat.change(event.currentTarget.value); chat.activate(); } },
  });
}
export function CourseChatRetry({ template }: { template: ReactNode }) {
  const chat = useChat();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { disabled: !chat.admitted, onClick: chat.retry });
}

export function CourseChatSend({ template }: { template: ReactNode }) {
  const chat = useChat();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { disabled: !chat.admitted || chat.sending || !chat.draft.trim(), onClick: chat.send });
}

export function CourseChatTab({ tab, template }: { tab: 'chat' | 'history'; template: ReactNode }) {
  const chat = useChat();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { disabled: !chat.admitted, onClick: () => chat.tab(tab) });
}

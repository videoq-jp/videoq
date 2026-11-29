import type { PendingCourseKeyboard } from './course-gesture-buffer';

export const courseKeyboardCancelCode = (contextId: string) => `videoq-course-cancel:${contextId}`;
type ReplayEnvironment = {
  dispatch: (target: EventTarget, event: KeyboardEvent) => void;
  frame: (signal: AbortSignal) => Promise<void>;
};
function frame(signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, 20);
    if (signal.aborted) done(); else signal.addEventListener('abort', done, { once: true });
  });
}

/** Uses the standard sensor's public keyboard events, never its private methods. */
export async function resumeCourseKeyboard(gesture: PendingCourseKeyboard, contextId: string, environment?: Partial<ReplayEnvironment>) {
  const { handle } = gesture, doc = handle.ownerDocument, view = doc.defaultView;
  if (!view) return false;
  const local = new AbortController();
  const signal = AbortSignal.any([gesture.signal, local.signal]);
  const dispatch = environment?.dispatch ?? ((target: EventTarget, event: KeyboardEvent) => { target.dispatchEvent(event); });
  const advance = environment?.frame ?? frame;
  const valid = () => !signal.aborted && handle.isConnected && !handle.closest('[hidden]') && doc.activeElement === handle && !doc.hidden;
  const lost = () => local.abort();
  const focus = (event: FocusEvent) => { if (event.target !== handle) lost(); };
  const visibility = () => { if (doc.hidden) lost(); };
  const send = (source: KeyboardEvent) => dispatch(handle, new view.KeyboardEvent('keydown', {
    code: source.code, key: source.key, shiftKey: source.shiftKey, altKey: source.altKey,
    ctrlKey: source.ctrlKey, metaKey: source.metaKey, repeat: source.repeat, bubbles: true, cancelable: true,
  }));
  if (!valid()) return false;
  view.addEventListener('blur', lost); view.addEventListener('pagehide', lost);
  doc.addEventListener('focusin', focus); doc.addEventListener('visibilitychange', visibility);
  let started = false, complete = false;
  try {
    send(gesture.activation); started = true;
    // The sensor installs its key listener on a task; row measurements also need a commit.
    for (let attempt = 0; attempt < 25 && handle.getAttribute('aria-pressed') !== 'true'; attempt++) {
      await advance(signal); if (!valid()) return false;
    }
    if (handle.getAttribute('aria-pressed') !== 'true') return false;
    await advance(signal);
    for (const key of gesture.keys) {
      if (!valid()) return false;
      send(key); await advance(signal);
    }
    if (!valid()) return false;
    complete = true;
    return true;
  } finally {
    view.removeEventListener('blur', lost); view.removeEventListener('pagehide', lost);
    doc.removeEventListener('focusin', focus); doc.removeEventListener('visibilitychange', visibility);
    if (started && !complete) {
      const cancel = () => dispatch(doc, new view.KeyboardEvent('keydown', { code: courseKeyboardCancelCode(contextId), cancelable: true }));
      cancel();
      // Covers cancellation before the standard sensor's delayed listener attachment.
      setTimeout(cancel, 0);
    }
  }
}

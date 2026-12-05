/** Reveal a newly focused result after existing wheel momentum has settled.
 * New user input or a focus change takes precedence over the pending reveal.
 */
export function revealAfterScrollSettles(target: HTMLElement): () => void {
  let previousY = window.scrollY;
  let previousTop = target.getBoundingClientRect().top;
  let stableSince: number | null = null;
  let frame = 0;
  let canceled = false;
  const inputEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'pagehide', 'blur', 'visibilitychange'] as const;
  const cancel = () => {
    if (canceled) return;
    canceled = true;
    cancelAnimationFrame(frame);
    for (const event of inputEvents) window.removeEventListener(event, cancel, true);
  };
  const tick = (timestamp: number) => {
    if (canceled) return;
    if (!target.isConnected || document.activeElement !== target) { cancel(); return; }
    const top = target.getBoundingClientRect().top;
    if (window.scrollY === previousY && Math.abs(top - previousTop) < 0.5) stableSince ??= timestamp;
    else stableSince = null;
    previousY = window.scrollY;
    previousTop = top;
    if (stableSince !== null && timestamp - stableSince >= 100) {
      cancel();
      target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  for (const event of inputEvents) window.addEventListener(event, cancel, { capture: true, passive: true });
  frame = requestAnimationFrame(tick);
  return cancel;
}

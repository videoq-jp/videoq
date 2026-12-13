import { useLayoutEffect, useState, type RefObject } from 'react';

const FOCUSABLE = 'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"]),[contenteditable="true"]';

// Disabled controls (including those inside a disabled fieldset) and hidden ones cannot take focus.
function hasVisibleFocusable(node: HTMLElement) {
  return Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE))
    .some(element => !element.matches(':disabled') && element.getClientRects().length > 0 && !(element instanceof HTMLInputElement && element.type === 'hidden'));
}

/**
 * A scroll area that overflows but holds nothing focusable (for example while
 * every control is disabled during a pending request) cannot be scrolled with
 * the keyboard. Make it a tab stop only in that case so the normal tab order
 * is unchanged (axe scrollable-region-focusable).
 */
export function useKeyboardScrollable(ref: RefObject<HTMLElement | null>) {
  const [needed, setNeeded] = useState(false)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const update = () => setNeeded(node.scrollHeight > node.clientHeight && !hasVisibleFocusable(node))
    update()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    observer?.observe(node)
    const mutations = new MutationObserver(update)
    mutations.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'tabindex'] })
    return () => { observer?.disconnect(); mutations.disconnect() }
  }, [ref])
  return needed
}

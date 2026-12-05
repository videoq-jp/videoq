import { useEffect, useLayoutEffect, useRef } from 'react';

/** DOM reordering can blur a focused control; restore only while focus is on the document. */
export function useCourseMoveFocus() {
  const control = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const clear = () => { control.current = null; };
    const pointer = (event: PointerEvent) => { if (event.target !== control.current) clear(); };
    const keyboard = (event: KeyboardEvent) => { if (event.key === 'Tab' || event.key === 'Escape') clear(); };
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('keydown', keyboard, true);
    return () => {
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('keydown', keyboard, true);
    };
  }, []);
  useLayoutEffect(() => {
    const button = control.current;
    if (!button?.isConnected) { control.current = null; return; }
    if (document.activeElement === document.body) button.focus();
    else if (document.activeElement !== button) control.current = null;
    if (document.activeElement === button) {
      const rect = button.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight) button.scrollIntoView?.({ block: 'center' });
    }
  });
  return (button: HTMLButtonElement) => {
    if (document.activeElement === button) control.current = button;
  };
}

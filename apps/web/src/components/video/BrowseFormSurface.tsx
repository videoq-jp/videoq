import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Dialog, type UseDialogResult } from '@/components/ui/dialog';

/** Browse forms live in the page; legacy callers retain their original dialog. */
export function BrowseFormSurface({ inline, dialog, width, scroll, children, returnFocusSelector }: {
  inline: boolean; dialog: UseDialogResult; width: string; scroll?: 'inner' | 'outer'; children: ReactNode; returnFocusSelector?: string;
}) {
  return inline ? <PageForm dialog={dialog} returnFocusSelector={returnFocusSelector}>{children}</PageForm>
    : <Dialog {...dialog.dialogProps} width={width} scroll={scroll}>{children}</Dialog>;
}

function PageForm({ dialog, children, returnFocusSelector }: { dialog: UseDialogResult; children: ReactNode; returnFocusSelector?: string }) {
  const root = useRef<HTMLElement>(null);
  const heading = dialog.headingProps.ref;
  useLayoutEffect(() => {
    const panel = root.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    heading.current?.focus({ preventScroll: true });
    panel?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    return () => {
      if (panel?.contains(document.activeElement) || document.activeElement === document.body) {
        const target = opener?.isConnected && opener !== document.body ? opener
          : returnFocusSelector ? document.querySelector<HTMLElement>(returnFocusSelector) : null;
        target?.focus();
      }
    };
  }, [heading, returnFocusSelector]);
  return <section ref={root} aria-labelledby={dialog.headingProps.id}
    className="my-6 w-full min-w-0 max-w-3xl scroll-mt-4 [--modal-dialog-width:100%]">
    {children}
  </section>;
}

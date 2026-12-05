import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Dialog, type UseDialogResult } from '@/components/ui/dialog';

/** Browse forms live in the page; legacy callers retain their original dialog. */
export function BrowseFormSurface({ inline, dialog, width, scroll, children }: {
  inline: boolean; dialog: UseDialogResult; width: string; scroll?: 'inner' | 'outer'; children: ReactNode;
}) {
  return inline ? <PageForm dialog={dialog}>{children}</PageForm>
    : <Dialog {...dialog.dialogProps} width={width} scroll={scroll}>{children}</Dialog>;
}

function PageForm({ dialog, children }: { dialog: UseDialogResult; children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const heading = dialog.headingProps.ref;
  useLayoutEffect(() => {
    const panel = root.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    heading.current?.focus({ preventScroll: true });
    panel?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    return () => {
      if (opener?.isConnected && (panel?.contains(document.activeElement) || document.activeElement === document.body)) opener.focus();
    };
  }, [heading]);
  return <section ref={root} aria-labelledby={dialog.headingProps.id}
    className="my-6 w-full min-w-0 max-w-3xl scroll-mt-4 [--modal-dialog-width:100%]">
    {children}
  </section>;
}

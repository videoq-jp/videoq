import type { ComponentProps } from 'react';

/** Original Lucide Search geometry (ISC), usable without a client context. */
export function VideoLibrarySearchIcon({ className, ...props }: ComponentProps<'svg'>) {
  return <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    className={`lucide lucide-search${className ? ` ${className}` : ''}`} aria-hidden="true" {...props}><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>;
}

import type { ReactNode } from 'react';

/** DADS disclosure: native details/summary, stable descriptive title, explicit open icon. */
export function BrowseDisclosure({ title, children }: { title: string; children: ReactNode }) {
  return <details className="group/disclosure min-w-0">
    <summary className="flex min-h-12 w-fit max-w-full cursor-pointer list-none items-center gap-2 rounded-4 text-std-17B-170 text-key-900 underline underline-offset-[0.1875rem] hover:decoration-[0.1875rem] focus-visible:outline focus-visible:outline-4 focus-visible:outline-black focus-visible:outline-offset-2 focus-visible:bg-yellow-300 focus-visible:ring-2 focus-visible:ring-yellow-300 [&::-webkit-details-marker]:hidden">
      <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" className="shrink-0 transition-transform group-open/disclosure:rotate-90"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
      {title}
    </summary>
    <div className="min-w-0 pt-4">{children}</div>
  </details>;
}

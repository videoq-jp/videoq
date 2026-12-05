'use client';

/** Keep the current search/hash state while moving past repeated navigation. */
export function BrowseSkipLink({ label }: { label: string }) {
  return <a href="#browse-main" className="app-focus sr-only text-std-16B-170 text-blue-1000 underline focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:bg-yellow-300 focus:px-4 focus:py-3"
    onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const main = document.getElementById('browse-main');
      if (!main) return;
      event.preventDefault();
      main.focus({ preventScroll: true });
      main.scrollIntoView({ block: 'start' });
    }}>{label}</a>;
}

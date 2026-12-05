import { MenuList } from '../ui/menu-list';
import type { ReactNode } from 'react';

/** Exact list routes opt into this shell; viewers and chat retain their own shell. */
export function BrowseWorkspace({ navigation, children }: { navigation: ReactNode; children: ReactNode }) {
  return <div className="mx-auto grid w-full max-w-[100rem] flex-1 grid-cols-1 gap-8 px-6 pt-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
    <aside className="hidden min-w-0 lg:block">
      <div className="sticky top-[calc(var(--app-header-offset,5rem)+2rem)] max-h-[calc(100dvh-var(--app-header-offset,5rem)-4rem)] overflow-y-auto overscroll-contain p-2">{navigation}</div>
    </aside>
    <main id="browse-main" tabIndex={-1} className="app-focus min-w-0 scroll-mt-4 pb-24">{children}</main>
  </div>;
}

export function BrowseNavigationList({ label, children }: { label: string; children: ReactNode }) {
  return <nav aria-label={label} data-browse-navigation><MenuList className="space-y-2">{children}</MenuList></nav>;
}

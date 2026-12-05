import type { ReactNode } from 'react';

/** Compact page-specific heading; leaves shared viewer/chat layouts untouched. */
export function BrowsePageHeader({ title, description, action }: { title: string; description: string; action: ReactNode }) {
  return <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
    <hgroup className="min-w-0">
      <h1 className="break-words text-std-24B-150 md:text-std-32B-150">{title}</h1>
      <p className="mt-2 text-std-16N-170 text-solid-gray-700">{description}</p>
    </hgroup>
    {action}
  </header>;
}

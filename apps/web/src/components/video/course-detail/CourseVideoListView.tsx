import type { ReactNode } from 'react';

export function CourseVideoListView({ count, add, children }: { count: ReactNode; add?: ReactNode; children: ReactNode }) {
  return <aside className="flex h-full min-h-0 flex-col">
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden border border-solid-gray-420 bg-white">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-solid-gray-200 px-5 py-4">{count}{add}</div>
      {children}
    </div>
  </aside>;
}
export function CourseVideoListEmptyView({ message, hint, add }: { message: string; hint?: string; add?: ReactNode }) {
  return <div className="flex flex-col items-center gap-3 py-10 text-center">
    <p className="text-std-17N-170 text-solid-gray-600">{message}</p>
    {hint !== undefined && <><p className="text-dns-14N-130 text-solid-gray-600">{hint}</p>{add}</>}
  </div>;
}

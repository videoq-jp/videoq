import type { ComponentProps, ReactNode } from 'react';

/** Original shared viewer row, independent of translation and selection state. */
export function SharedVideoItemView({ title, isSelected, status, ...props }: {
  title: string; isSelected: boolean; status: ReactNode;
} & Omit<ComponentProps<'button'>, 'title' | 'children' | 'className' | 'aria-pressed'>) {
  return <button type="button" aria-pressed={isSelected} {...props}
    className={`flex w-full items-center gap-2 p-3 text-left rounded-8 transition-colors app-focus ${
      isSelected ? 'border-l-4 border-key-900 bg-key-50' : 'hover:bg-solid-gray-50'
    }`}>
    <span className="flex-1 min-w-0">
      <span className={`block truncate ${isSelected ? 'text-std-17B-170 text-key-900' : 'text-std-17N-170 text-solid-gray-800'}`}>{title}</span>
      {status}
    </span>
  </button>;
}

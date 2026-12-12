import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/digital-agency/cn';

export type TabItem<Id extends string = string> = { id: Id; label: ReactNode; icon?: ReactNode };

export type TabsVariant = 'underline' | 'stretch' | 'text';

const listStyles: Record<TabsVariant, string> = {
  underline: 'flex shrink-0 gap-1 overflow-x-auto border-b border-solid-gray-420 px-2',
  stretch: 'flex shrink-0 border-b border-solid-gray-200 bg-white',
  text: 'flex w-full flex-wrap gap-4',
};

const tabStyles: Record<TabsVariant, { base: string; active: string; inactive: string }> = {
  underline: {
    base: 'flex min-h-12 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-oln-16N-100 transition-colors app-focus focus-visible:-outline-offset-4',
    active: 'border-key-900 font-bold text-solid-gray-800',
    inactive: 'border-transparent text-solid-gray-600 hover:text-solid-gray-800',
  },
  stretch: {
    base: 'app-focus min-h-12 flex-1 flex items-center justify-center gap-2 py-3 text-oln-16B-100 transition-colors',
    active: 'text-key-900 border-b-2 border-key-900',
    inactive: 'text-solid-gray-536 hover:text-solid-gray-800',
  },
  text: {
    base: 'app-focus min-h-11 rounded-4 px-2 text-oln-16N-100 hover:underline disabled:text-solid-gray-300 disabled:no-underline',
    active: 'font-bold text-key-900 underline underline-offset-4',
    inactive: 'text-solid-gray-600',
  },
};

/** Index of the tab a key moves to, or undefined when the key is not a tab key. */
export function nextTabIndex(count: number, index: number, key: string): number | undefined {
  if (count === 0) return undefined;
  switch (key) {
    case 'ArrowRight': return (index + 1) % count;
    case 'ArrowLeft': return (index - 1 + count) % count;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return undefined;
  }
}

/**
 * The only tab list in the app. Follows the WAI-ARIA tabs pattern:
 * roving tabindex, ArrowLeft/ArrowRight/Home/End move focus and select (automatic activation).
 * Pass `idPrefix` when the tab panels exist, so each tab gets `aria-controls={idPrefix}-panel-{id}`.
 */
export function Tabs<Id extends string>({ items, value, onChange, label, idPrefix, variant = 'underline', disabled = false, className }: {
  items: readonly TabItem<Id>[];
  value: Id;
  onChange?: (id: Id) => void;
  /** Accessible name of the tab list. */
  label: string;
  idPrefix?: string;
  variant?: TabsVariant;
  disabled?: boolean;
  className?: string;
}) {
  const refs = useRef(new Map<Id, HTMLButtonElement>());
  const styles = tabStyles[variant];
  const activeIndex = Math.max(0, items.findIndex(item => item.id === value));

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const next = nextTabIndex(items.length, activeIndex, event.key);
    if (next === undefined || !onChange) return;
    event.preventDefault();
    const id = items[next].id;
    onChange(id);
    refs.current.get(id)?.focus();
  };

  return <div role="tablist" aria-label={label} className={cn(listStyles[variant], className)}>
    {items.map(item => {
      const isActive = item.id === value;
      return <button
        key={item.id}
        ref={element => { if (element) refs.current.set(item.id, element); else refs.current.delete(item.id); }}
        id={idPrefix ? `${idPrefix}-tab-${item.id}` : undefined}
        type="button"
        role="tab"
        aria-selected={isActive}
        aria-controls={idPrefix ? `${idPrefix}-panel-${item.id}` : undefined}
        tabIndex={isActive ? 0 : -1}
        disabled={disabled}
        onClick={onChange ? () => onChange(item.id) : undefined}
        onKeyDown={handleKeyDown}
        className={cn(styles.base, isActive ? styles.active : styles.inactive)}
      >
        {item.icon}
        {item.label}
      </button>;
    })}
  </div>;
}

import type { KeyboardEventHandler, ReactNode } from 'react';

export type PreparedPanelTab<Tab extends string = string> = { id: Tab; label: ReactNode; icon: ReactNode };

/** Original tab markup, usable with Server-prepared labels and icons. */
export function PanelTabsView<Tab extends string>({ tabs, activeTab, idPrefix, label, onChange, onKeyDown }: {
  tabs: readonly PreparedPanelTab<Tab>[]; activeTab: Tab; idPrefix: string; label: string;
  onChange?: (tab: Tab) => void; onKeyDown?: KeyboardEventHandler<HTMLButtonElement>;
}) {
  return <div role="tablist" aria-label={label} className="flex shrink-0 gap-1 overflow-x-auto border-b border-solid-gray-420 px-2">
    {tabs.map(tab => {
      const isActive = tab.id === activeTab;
      return <button key={tab.id} id={`${idPrefix}-tab-${tab.id}`} type="button" role="tab"
        aria-selected={isActive} aria-controls={`${idPrefix}-panel-${tab.id}`} tabIndex={isActive ? 0 : -1}
        onClick={onChange ? () => onChange(tab.id) : undefined} onKeyDown={onKeyDown}
        className={`flex min-h-12 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-oln-16N-100 transition-colors app-focus focus-visible:-outline-offset-4 ${
          isActive ? 'border-key-900 font-bold text-solid-gray-800' : 'border-transparent text-solid-gray-600 hover:text-solid-gray-800'
        }`}>
        {tab.icon}
        {tab.label}
      </button>;
    })}
  </div>;
}

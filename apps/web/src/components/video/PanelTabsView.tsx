import type { ReactNode } from 'react';
import { Tabs } from '@/components/ui/tabs';

export type PreparedPanelTab<Tab extends string = string> = { id: Tab; label: ReactNode; icon: ReactNode };

/** Viewer side-panel tabs, usable with Server-prepared labels and icons. */
export function PanelTabsView<Tab extends string>({ tabs, activeTab, idPrefix, label, onChange }: {
  tabs: readonly PreparedPanelTab<Tab>[]; activeTab: Tab; idPrefix: string; label: string;
  onChange?: (tab: Tab) => void;
}) {
  return <Tabs items={tabs} value={activeTab} idPrefix={idPrefix} label={label} onChange={onChange} />;
}

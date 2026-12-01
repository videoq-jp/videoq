'use client';
import { Children, cloneElement, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import { nextViewerTab, type PanelTab } from '../lib/video/viewer-tabs';
import { preparedElement } from './prepared-element';

export function PreparedTabs({ template, tabs, activeTab, idPrefix, onChange }: {
  template: ReactNode; tabs: readonly PanelTab[]; activeTab: PanelTab; idPrefix: string; onChange: (tab: PanelTab) => void;
}) {
  const keyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const next = nextViewerTab(tabs, activeTab, event.key);
    if (!next) return;
    event.preventDefault(); onChange(next); document.getElementById(`${idPrefix}-tab-${next}`)?.focus();
  };
  const list = preparedElement<ComponentProps<'div'>>(template);
  const buttons = Children.toArray(list.props.children);
  if (buttons.length !== tabs.length) throw new Error('Prepared tabs do not match available panels');
  return cloneElement(list, { children: buttons.map((button, index) => {
    const tab = tabs[index];
    return cloneElement(preparedElement<ComponentProps<'button'>>(button), { key: tab, id: `${idPrefix}-tab-${tab}`, 'aria-controls': `${idPrefix}-panel-${tab}`, onClick: () => onChange(tab), onKeyDown: keyDown });
  }) });
}

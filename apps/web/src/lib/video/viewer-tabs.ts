export type PanelTab = 'videos' | 'assistant' | 'overview' | 'qa' | 'details';

export function nextViewerTab(tabs: readonly PanelTab[], active: PanelTab, key: string) {
  const index = tabs.indexOf(active);
  return { ArrowRight: tabs[(index + 1) % tabs.length], ArrowLeft: tabs[(index - 1 + tabs.length) % tabs.length], Home: tabs[0], End: tabs[tabs.length - 1] }[key];
}

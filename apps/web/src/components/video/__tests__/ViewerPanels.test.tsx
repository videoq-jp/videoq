import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { PanelTabs, type PanelTab } from '@/components/video/ViewerPanels';

it('keeps keyboard focus, selection and panel associations together across desktop and mobile tabs', () => {
  function Panels({ mobile }: { mobile: boolean }) {
    const [requested, setRequested] = useState<PanelTab>('assistant');
    const tabs: PanelTab[] = mobile ? ['assistant', 'videos', 'details'] : ['videos', 'assistant'];
    const active = tabs.includes(requested) ? requested : 'assistant';
    return <PanelTabs tabs={tabs} activeTab={active} idPrefix="course" onChange={setRequested} />;
  }
  const { rerender } = render(<Panels mobile={false} />);
  const assistant = screen.getByRole('tab', { name: 'videos.shared.tabs.assistant' });
  assistant.focus();
  fireEvent.keyDown(assistant, { key: 'ArrowRight' });
  const videos = screen.getByRole('tab', { name: 'videos.shared.tabs.videos' });
  expect(videos).toHaveFocus();
  expect(videos).toHaveAttribute('aria-selected', 'true');
  expect(videos).toHaveAttribute('aria-controls', 'course-panel-videos');
  expect(assistant).toHaveAttribute('tabindex', '-1');
  fireEvent.keyDown(videos, { key: 'End' });
  expect(assistant).toHaveFocus();
  fireEvent.keyDown(assistant, { key: 'Home' });
  expect(videos).toHaveFocus();
  rerender(<Panels mobile />);
  fireEvent.keyDown(videos, { key: 'ArrowRight' });
  const details = screen.getByRole('tab', { name: 'videos.shared.tabs.details' });
  expect(details).toHaveFocus();
  expect(details).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(details, { key: 'ArrowRight' });
  expect(assistant).toHaveFocus();
  fireEvent.keyDown(assistant, { key: 'ArrowLeft' });
  expect(details).toHaveFocus();
  rerender(<Panels mobile={false} />);
  expect(screen.queryByRole('tab', { name: 'videos.shared.tabs.details' })).not.toBeInTheDocument();
  expect(assistant).toHaveAttribute('aria-selected', 'true');
  expect(assistant).toHaveAttribute('tabindex', '0');
});

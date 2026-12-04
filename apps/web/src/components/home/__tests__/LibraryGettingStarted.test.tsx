import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LibraryGettingStarted } from '../LibraryGettingStarted';

const counts = { total: 20, completed: 20, pending: 0, processing: 0, indexing: 0, uploading: 0, error: 0 };
const course = { id: 42, name: 'Course', description: '', created_at: '', display_order: 0, video_count: 1, access_role: 'owner' };
const page = (data: unknown[], total = data.length) => ({ data, meta: { total, limit: 1, offset: 0 } });
beforeEach(() => {
  localStorage.removeItem('videoq:getting-started-dismissed:library-test');
  globalThis.__setTrpcHandler('videos.statusCounts', () => counts);
  globalThis.__setTrpcHandler('courses.list', () => page([course]));
  globalThis.__setTrpcHandler('chat.history', () => page([]));
});
async function openGuide() {
  const summary = await screen.findByText('home.gettingStarted.title', { selector: 'summary' });
  expect(summary.parentElement).not.toHaveAttribute('open');
  fireEvent.click(summary);
  return summary;
}
describe('library getting started', () => {
  it('keeps the first-question action and stored dismissal in a collapsed guide', async () => {
    render(<><button data-library-action="upload">Register video</button><LibraryGettingStarted userId="library-test" onUpload={vi.fn()} /></>);
    const summary = await openGuide();
    expect(screen.getByRole('link', { name: 'home.gettingStarted.steps.ask.action' })).toHaveAttribute('href', '/videos/courses/42');
    fireEvent.click(screen.getByRole('button', { name: 'home.gettingStarted.dismiss' }));
    expect(summary).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Register video' })).toHaveFocus();
    expect(localStorage.getItem('videoq:getting-started-dismissed:library-test')).toBe('1');
  });
  it('does not use joined courses as onboarding progress or query their history', async () => {
    globalThis.__setTrpcHandler('courses.list', () => page([{ ...course, access_role: 'member' }]));
    const history = vi.fn(); globalThis.__setTrpcHandler('chat.history', history);
    render(<LibraryGettingStarted userId="library-test" onUpload={vi.fn()} />);
    await openGuide();
    expect(screen.getByRole('link', { name: 'home.gettingStarted.steps.course.action' })).toHaveAttribute('href', '/videos/courses');
    expect(history).not.toHaveBeenCalled();
  });
  it('uses full progress without querying or depending on the filtered video list', async () => {
    const list = vi.fn(); globalThis.__setTrpcHandler('videos.list', list);
    const history = vi.fn(() => page([], 2));
    globalThis.__setTrpcHandler('chat.history', history);
    const { container } = render(<LibraryGettingStarted userId="library-test" onUpload={vi.fn()} />);
    await waitFor(() => expect(history).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    expect(list).not.toHaveBeenCalled();
  });
  it('retries guide failures without claiming the first step is incomplete', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('unavailable')).mockResolvedValue(counts);
    globalThis.__setTrpcHandler('videos.statusCounts', read);
    render(<LibraryGettingStarted userId="library-test" onUpload={vi.fn()} />);
    await openGuide();
    expect(screen.getByText('common.messages.connectionFailed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'home.gettingStarted.steps.upload.action' })).not.toBeInTheDocument();
    const retry = screen.getByRole('button', { name: 'settings.retry' });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    // Recovery replaces the error disclosure with the ready (initially closed) guide.
    await waitFor(() => expect(screen.queryByText('common.messages.connectionFailed')).not.toBeInTheDocument());
  });
});

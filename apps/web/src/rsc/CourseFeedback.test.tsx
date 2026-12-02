import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import Island from './CourseFeedbackIsland';
import { CourseFeedback, CourseFeedbackCancel, CourseFeedbackRetry, useCourseFeedback } from './CourseFeedback';
import { SessionAdmission } from './session-admission';
const { load, confirmed } = vi.hoisted(() => ({ load: vi.fn(), confirmed: vi.fn() }));
vi.mock('./course-feedback-loader', () => ({ loadCourseFeedback: load }));
vi.unmock('react-router');
function Controls() {
  const feedback = useCourseFeedback();
  return <><button onClick={() => { void feedback.confirm({ title: 'Remove lecture?', variant: 'danger', confirmLabel: 'Remove now', cancelLabel: 'Keep lecture' }).then(confirmed); }}>Remove lecture</button>
    <button onClick={() => { void feedback.toast({ message: 'Could not save', variant: 'error' }); }}>Report error</button></>;
}
function setup() {
  const frame = { subject: 'member', courseId: 42, locale: 'en' as 'ja' | 'en', ready: true, enabled: true };
  const content = () => <StrictMode><MemoryRouter><SessionAdmission value={{ subject: frame.subject, ready: frame.ready }}>
    <CourseFeedback {...frame} loading={<div role="status">Loading controls<CourseFeedbackCancel template={<button>Cancel loading</button>} /></div>}
      failure={<div role="alert">Controls failed<CourseFeedbackRetry template={<button>Retry controls</button>} /><CourseFeedbackCancel template={<button>Cancel loading</button>} /></div>}>
      <Controls />
    </CourseFeedback>
  </SessionAdmission></MemoryRouter></StrictMode>;
  const root = render(content());
  return { ...root, frame, refresh: () => root.rerender(content()) };
}
beforeEach(() => { load.mockReset().mockResolvedValue({ default: Island }); confirmed.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('defers dependencies until interaction and uses the original confirmation and error notification', async () => {
  setup(); expect(load).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Remove lecture'));
  const dialog = await screen.findByRole('dialog', { name: 'Remove lecture?' }); expect(dialog).toBeVisible();
  expect(screen.getByText('Remove now')).toHaveClass('bg-error-1');
  fireEvent.click(screen.getByText('Remove now')); await waitFor(() => expect(confirmed).toHaveBeenCalledExactlyOnceWith(true));
  fireEvent.click(screen.getByText('Report error')); expect(await screen.findByRole('alert')).toHaveTextContent('Could not save'); expect(load).toHaveBeenCalledTimes(1);
});
it('returns false when the original confirmation is cancelled', async () => {
  setup(); fireEvent.click(screen.getByText('Remove lecture')); await screen.findByRole('dialog');
  fireEvent.click(screen.getByText('Keep lecture')); await waitFor(() => expect(confirmed).toHaveBeenCalledExactlyOnceWith(false));
});
it('does not load controls while admission or management is disabled', () => {
  const root = setup(); root.frame.ready = false; root.refresh();
  fireEvent.click(screen.getByText('Remove lecture')); fireEvent.click(screen.getByText('Report error'));
  expect(load).not.toHaveBeenCalled();
});
it('cancels queued confirmation and notification when admission is lost during loading', async () => {
  let resolve!: (module: { default: typeof Island }) => void;
  load.mockReturnValue(new Promise(r => { resolve = r; }));
  const root = setup(); fireEvent.click(screen.getByText('Remove lecture')); fireEvent.click(screen.getByText('Report error'));
  expect(await screen.findByRole('status')).toHaveTextContent('Loading controls');
  root.frame.ready = false; root.refresh(); await waitFor(() => expect(confirmed).toHaveBeenCalledExactlyOnceWith(false));
  root.frame.ready = true; root.refresh(); await act(async () => { resolve({ default: Island }); });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
it('closes an active original confirmation when admission is lost and never revives its result', async () => {
  const root = setup(); fireEvent.click(screen.getByText('Remove lecture')); await screen.findByRole('dialog');
  root.frame.enabled = false; root.refresh(); await waitFor(() => expect(confirmed).toHaveBeenCalledExactlyOnceWith(false));
  root.frame.enabled = true; root.refresh(); expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it.each(['subject', 'courseId', 'locale'] as const)('discards old %s lifetime during a pending import', async field => {
  let resolve!: (module: { default: typeof Island }) => void;
  load.mockReturnValue(new Promise(r => { resolve = r; }));
  const root = setup(); fireEvent.click(screen.getByText('Remove lecture')); await screen.findByRole('status');
  if (field === 'subject') root.frame.subject = 'another';
  if (field === 'courseId') root.frame.courseId = 43;
  if (field === 'locale') root.frame.locale = 'ja';
  root.refresh(); await act(async () => { resolve({ default: Island }); });
  expect(confirmed).toHaveBeenCalledExactlyOnceWith(false); expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it('offers explicit retry after a failed chunk and settles cancellation without writing', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  load.mockRejectedValueOnce(new Error('chunk failed'));
  setup(); fireEvent.click(screen.getByText('Remove lecture')); expect(await screen.findByRole('alert')).toHaveTextContent('Controls failed');
  expect(confirmed).not.toHaveBeenCalled(); fireEvent.click(screen.getByText('Retry controls')); await screen.findByRole('dialog');
  fireEvent.click(screen.getByText('Keep lecture')); await waitFor(() => expect(confirmed).toHaveBeenCalledExactlyOnceWith(false));
  expect(load).toHaveBeenCalledTimes(2);
});
it('cancels a failed import and permits a fresh later action', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}); load.mockRejectedValueOnce(new Error('chunk failed'));
  setup(); fireEvent.click(screen.getByText('Remove lecture')); await screen.findByRole('alert'); fireEvent.click(screen.getByText('Cancel loading'));
  await waitFor(() => expect(confirmed).toHaveBeenCalledExactlyOnceWith(false));
  fireEvent.click(screen.getByText('Remove lecture')); await screen.findByRole('dialog'); fireEvent.click(screen.getByText('Remove now'));
  await waitFor(() => expect(confirmed).toHaveBeenLastCalledWith(true));
});
it('settles queued confirmations when unmounted', async () => {
  load.mockReturnValue(new Promise(() => {})); const root = setup(); fireEvent.click(screen.getByText('Remove lecture')); await screen.findByRole('status');
  root.unmount(); await waitFor(() => expect(confirmed).toHaveBeenCalledExactlyOnceWith(false));
});

it('rejects the old pending operation after owner A to B to A', async () => {
  let resolve!: (module: { default: typeof Island }) => void;
  load.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  const root = setup(); fireEvent.click(screen.getByText('Remove lecture')); await screen.findByRole('status');
  root.frame.subject = 'another'; root.refresh(); root.frame.subject = 'member'; root.refresh();
  await act(async () => { resolve({ default: Island }); });
  expect(confirmed).toHaveBeenCalledExactlyOnceWith(false); expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Remove lecture')); await screen.findByRole('dialog'); fireEvent.click(screen.getByText('Remove now'));
  await waitFor(() => expect(confirmed).toHaveBeenLastCalledWith(true));
});
it('settles an active confirmation on unmount', async () => {
  const root = setup(); fireEvent.click(screen.getByText('Remove lecture')); await screen.findByRole('dialog');
  root.unmount(); await waitFor(() => expect(confirmed).toHaveBeenCalledExactlyOnceWith(false));
});

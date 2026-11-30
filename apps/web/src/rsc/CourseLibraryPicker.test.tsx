import { StrictMode, useLayoutEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { CourseLibraryPicker, CourseLibraryPickerButton, CourseLibraryPickerCancel, CourseLibraryPickerRetry } from './CourseLibraryPicker';
import { CourseOperations, useCourseOperations } from './CourseOperations';
import { SessionAdmission } from './session-admission';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
import type { CourseLibraryPickerIslandProps } from './course-library-picker-contract';
const { load, received } = vi.hoisted(() => ({ load: vi.fn(), received: vi.fn() }));
vi.mock('./course-library-picker-loader', () => ({ loadCourseLibraryPicker: load }));
vi.unmock('react-router');
function Island(props: CourseLibraryPickerIslandProps) {
  received(props); const [draft, setDraft] = useState('');
  return <div hidden={!props.open || !props.admitted}><input aria-label="Picker search" value={draft} onChange={event => setDraft(event.target.value)} />
    <button onClick={props.onClose}>Close picker</button><button onClick={() => { void props.onSaved(); }}>Save picked videos</button></div>;
}
function OperationStatus() { return <span data-testid="operation">{useCourseOperations().operation ?? 'idle'}</span>; }
function setup() {
  const initial = { subject: 'member', courseId: 42, locale: 'en' as 'ja' | 'en', canManage: true, ready: true };
  let change!: (patch: Partial<typeof initial>) => void;
  function Frame() {
    const [state, setState] = useState(initial);
    useLayoutEffect(() => { change = patch => setState(current => ({ ...current, ...patch })); }, []);
    return <SessionAdmission value={{ subject: state.subject, ready: state.ready }}><CourseOperations subject={state.subject} courseId={state.courseId} locale={state.locale}><OperationStatus /><CourseLibraryPicker {...state}
      loading={<div role="status">Loading picker<CourseLibraryPickerCancel template={<button>Cancel loading</button>} /></div>}
      failure={<div role="alert">Picker failed<CourseLibraryPickerRetry template={<button>Retry picker</button>} /><CourseLibraryPickerCancel template={<button>Cancel loading</button>} /></div>}>
      <CourseLibraryPickerButton template={<button>Add from library</button>} />
    </CourseLibraryPicker></CourseOperations></SessionAdmission>;
  }
  const loader = vi.fn(() => null), router = createMemoryRouter([{ id: 'main', path: '/', loader, element: <Frame /> }], { hydrationData: { loaderData: { main: null } } });
  const root = render(<StrictMode><RouterProvider router={router} /></StrictMode>);
  return { ...root, loader, change: (patch: Partial<typeof initial>) => act(() => change(patch)) };
}
beforeEach(() => { load.mockReset().mockResolvedValue({ default: Island }); received.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('loads only on activation and requests a root check before the private picker is exposed', async () => {
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try {
    setup(); expect(load).not.toHaveBeenCalled(); fireEvent.click(screen.getByText('Add from library')); await screen.findByLabelText('Picker search');
    expect(check).toHaveBeenCalledTimes(1); expect(load).toHaveBeenCalledTimes(1);
    expect(received.mock.lastCall![0]).toMatchObject({ subject: 'member', courseId: 42, locale: 'en', open: true, admitted: true });
  } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});
it('retains its search state after closing/reopening and restores the original trigger focus', async () => {
  setup(); const trigger = screen.getByText('Add from library'); trigger.focus(); fireEvent.click(trigger);
  const input = await screen.findByLabelText('Picker search'); fireEvent.change(input, { target: { value: 'Lecture' } });
  fireEvent.click(screen.getByText('Close picker')); expect(trigger).toHaveFocus(); expect(input).not.toBeVisible();
  fireEvent.click(trigger); expect(screen.getByLabelText('Picker search')).toBe(input); expect(input).toHaveValue('Lecture'); expect(load).toHaveBeenCalledTimes(1);
});
it('blocks activation for members and during root checks', () => {
  const app = setup(); app.change({ canManage: false }); expect(screen.getByText('Add from library')).toBeDisabled(); fireEvent.click(screen.getByText('Add from library'));
  app.change({ canManage: true, ready: false }); fireEvent.click(screen.getByText('Add from library')); expect(load).not.toHaveBeenCalled();
});
it('retains the picker instance while suspending admission and revalidates a completed write once after return', async () => {
  const app = setup(); fireEvent.click(screen.getByText('Add from library')); const input = await screen.findByLabelText('Picker search');
  fireEvent.change(input, { target: { value: 'Question' } }); app.change({ ready: false });
  expect(input).not.toBeVisible(); const props = received.mock.lastCall![0] as CourseLibraryPickerIslandProps;
  await act(async () => { await props.onSaved(); }); expect(app.loader).not.toHaveBeenCalled();
  app.change({ ready: true }); await waitFor(() => expect(app.loader).toHaveBeenCalledTimes(1));
  expect(screen.getByLabelText('Picker search')).toBe(input); expect(input).toHaveValue('Question'); app.change({ ready: true }); expect(app.loader).toHaveBeenCalledTimes(1);
});
it('refreshes the actual Router after saving and closes without another refresh', async () => {
  const app = setup(); fireEvent.click(screen.getByText('Add from library')); await screen.findByLabelText('Picker search');
  fireEvent.click(screen.getByText('Save picked videos')); await waitFor(() => expect(app.loader).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByText('Close picker')); expect(app.loader).toHaveBeenCalledTimes(1);
});
it.each(['subject', 'courseId', 'locale'] as const)('rejects old %s callbacks and uses a fresh picker lifetime', async field => {
  const app = setup(); fireEvent.click(screen.getByText('Add from library')); await screen.findByLabelText('Picker search');
  const old = received.mock.lastCall![0] as CourseLibraryPickerIslandProps;
  app.change(field === 'subject' ? { subject: 'another' } : field === 'courseId' ? { courseId: 43 } : { locale: 'ja' });
  await act(async () => { await old.onSaved(); old.onClose(); }); expect(app.loader).not.toHaveBeenCalled(); expect(screen.queryByLabelText('Picker search')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Add from library')); expect(await screen.findByLabelText('Picker search')).toHaveValue('');
});
it('does not revive A to B to A callbacks or flush a previous owner dirty refresh', async () => {
  const app = setup(); fireEvent.click(screen.getByText('Add from library')); await screen.findByLabelText('Picker search');
  const old = received.mock.lastCall![0] as CourseLibraryPickerIslandProps; app.change({ ready: false });
  await act(async () => { await old.onSaved(); }); app.change({ subject: 'another' }); app.change({ subject: 'member', ready: true });
  await act(async () => { await old.onSaved(); old.onClose(); }); expect(app.loader).not.toHaveBeenCalled();
});
it('shows explicit retry/cancel controls for a failed chunk and recovers using a new lazy generation', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}); load.mockRejectedValueOnce(new Error('chunk failed'));
  setup(); fireEvent.click(screen.getByText('Add from library')); await screen.findByRole('alert'); fireEvent.click(screen.getByText('Retry picker'));
  expect(await screen.findByLabelText('Picker search')).toBeVisible(); expect(load).toHaveBeenCalledTimes(2);
});
it('cancels pending loading and ignores old callbacks after unmount', async () => {
  let finish!: (module: { default: typeof Island }) => void; load.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const app = setup(); fireEvent.click(screen.getByText('Add from library')); await screen.findByRole('status'); fireEvent.click(screen.getByText('Cancel loading'));
  await act(async () => { finish({ default: Island }); }); expect(screen.getByLabelText('Picker search')).not.toBeVisible();
  const old = received.mock.lastCall![0] as CourseLibraryPickerIslandProps; app.unmount();
  await act(async () => { await old.onSaved(); old.onClose(); }); expect(app.loader).not.toHaveBeenCalled();
});

it('releases the dialog lease on management-role loss and discards that role lifetime callbacks', async () => {
  const app = setup(); fireEvent.click(screen.getByText('Add from library')); await screen.findByLabelText('Picker search');
  const old = received.mock.lastCall![0] as CourseLibraryPickerIslandProps; expect(screen.getByTestId('operation')).toHaveTextContent('library');
  app.change({ canManage: false }); expect(screen.getByTestId('operation')).toHaveTextContent('idle');
  await act(async () => { await old.onSaved(); old.onClose(); }); expect(app.loader).not.toHaveBeenCalled();
  app.change({ canManage: true }); fireEvent.click(screen.getByText('Add from library')); expect(await screen.findByLabelText('Picker search')).toBeVisible();
});

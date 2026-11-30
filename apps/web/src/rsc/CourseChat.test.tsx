import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { CourseChat, CourseChatInput, CourseChatRetry, CourseChatSend } from './CourseChat';
import { SessionAdmission } from './session-admission';
import { CourseChatViewerContext } from './course-chat-viewer-context';
const { load, inputs } = vi.hoisted(() => ({ load: vi.fn(), inputs: vi.fn() }));
vi.mock('./course-chat-loader', () => ({ loadCourseChat: load }));
const props = { subject: 'member', courseId: 7, locale: 'en' as const, canManage: true,
  loading: <p>Loading</p>, failure: <CourseChatRetry template={<button>Retry chat</button>} />,
  onVideoPlay: vi.fn(), onComposerFocus: vi.fn(), initial: <CourseChatInput template={<input aria-label="Prepared input" />} /> };
beforeEach(() => { load.mockReset(); inputs.mockReset(); });
it.each([false, true])('notifies the viewer immediately on prepared focus, with explicit override: %s', override => {
  load.mockImplementation(() => new Promise(() => {}));
  const viewerFocus = vi.fn(), explicitFocus = vi.fn();
  const root = render(<CourseChatViewerContext value={{ onVideoPlay: vi.fn(), onComposerFocus: viewerFocus }}>
    <SessionAdmission value={{ subject: 'member', ready: false }}><CourseChat {...props} onComposerFocus={override ? explicitFocus : undefined} /></SessionAdmission>
  </CourseChatViewerContext>);
  fireEvent.focus(screen.getByLabelText('Prepared input'));
  expect(viewerFocus).not.toHaveBeenCalled(); expect(explicitFocus).not.toHaveBeenCalled(); expect(load).not.toHaveBeenCalled();
  root.rerender(<CourseChatViewerContext value={{ onVideoPlay: vi.fn(), onComposerFocus: viewerFocus }}>
    <SessionAdmission value={{ subject: 'member', ready: true }}><CourseChat {...props} onComposerFocus={override ? explicitFocus : undefined} /></SessionAdmission>
  </CourseChatViewerContext>);
  act(() => { screen.getByLabelText('Prepared input').focus(); });
  expect(override ? explicitFocus : viewerFocus).toHaveBeenCalled();
  expect(override ? viewerFocus : explicitFocus).not.toHaveBeenCalled();
  expect(load).toHaveBeenCalledTimes(1);
});
it('does not import chat before focus and transfers the latest draft typed during loading', async () => {
  let finish!: (value: { default: (props: { initialInput?: string }) => React.ReactNode }) => void;
  load.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  render(<CourseChat {...props} />); expect(load).not.toHaveBeenCalled();
  fireEvent.focus(screen.getByLabelText('Prepared input')); fireEvent.change(screen.getByLabelText('Prepared input'), { target: { value: 'Draft while loading' } });
  await act(async () => { finish({ default: props => { inputs(props); return <input aria-label="Full input" defaultValue={props.initialInput} />; } }); });
  expect(await screen.findByLabelText('Full input')).toHaveValue('Draft while loading'); expect(load).toHaveBeenCalledTimes(1);
});
it('waits during admission and preserves the prepared draft after a failed load', async () => {
  load.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue({ default: ({ initialInput }: { initialInput?: string }) => <input aria-label="Full input" defaultValue={initialInput} /> });
  const root = render(<SessionAdmission value={{ subject: 'member', ready: false }}><CourseChat {...props} /></SessionAdmission>);
  expect(screen.getByLabelText('Prepared input')).toBeDisabled(); expect(load).not.toHaveBeenCalled();
  root.rerender(<SessionAdmission value={{ subject: 'member', ready: true }}><CourseChat {...props} /></SessionAdmission>);
  fireEvent.change(screen.getByLabelText('Prepared input'), { target: { value: 'Retained draft' } });
  await screen.findByRole('button', { name: 'Retry chat' }); expect(screen.getByLabelText('Prepared input')).toHaveValue('Retained draft');
  fireEvent.click(screen.getByRole('button', { name: 'Retry chat' })); await waitFor(() => expect(screen.getByLabelText('Full input')).toHaveValue('Retained draft'));
});
it.each([false, true])('hands over focus and selection unless the user moved elsewhere: %s', async moved => {
  let finish!: (value: { default: (props: { initialInput?: string; onComposerMount?: (input: HTMLInputElement | null) => void }) => React.ReactNode }) => void;
  load.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  render(<><CourseChat {...props} /><button>Outside chat</button></>);
  act(() => { screen.getByLabelText('Prepared input').focus(); });
  const prepared = screen.getByLabelText<HTMLInputElement>('Prepared input');
  fireEvent.change(prepared, { target: { value: 'Selected draft' } }); prepared.setSelectionRange(2, 7, 'backward');
  if (moved) act(() => { screen.getByRole('button', { name: 'Outside chat' }).focus(); });
  await act(async () => { finish({ default: ({ initialInput, onComposerMount }) => <input ref={onComposerMount} aria-label="Full input" defaultValue={initialInput} /> }); });
  const input = await screen.findByLabelText<HTMLInputElement>('Full input');
  if (moved) expect(screen.getByRole('button', { name: 'Outside chat' })).toHaveFocus();
  else { expect(input).toHaveFocus(); expect(input.selectionStart).toBe(2); expect(input.selectionEnd).toBe(7); expect(input.selectionDirection).toBe('backward'); }
});

it('queues one Enter send while loading and ignores composition or duplicate submission', async () => {
  let finish!: (value: { default: (props: { initialSend?: { question: string } }) => React.ReactNode }) => void;
  load.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  render(<CourseChat {...props} initial={<><CourseChatInput template={<input aria-label="Prepared input" />} /><CourseChatSend template={<button>Send prepared</button>} /></>} />);
  fireEvent.change(screen.getByLabelText('Prepared input'), { target: { value: 'Question' } });
  fireEvent.keyDown(screen.getByLabelText('Prepared input'), { key: 'Enter', isComposing: true }); expect(screen.getByRole('button', { name: 'Send prepared' })).toBeEnabled();
  fireEvent.keyDown(screen.getByLabelText('Prepared input'), { key: 'Enter' }); expect(screen.getByRole('button', { name: 'Send prepared' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Send prepared' }));
  await act(async () => { finish({ default: props => { inputs(props); return <p>Full chat</p>; } }); });
  expect(await screen.findByText('Full chat')).toBeVisible(); expect(inputs.mock.calls.at(-1)?.[0].initialSend.question).toBe('Question'); expect(load).toHaveBeenCalledTimes(1);
});

import { fireEvent, render, screen, within, act } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { TFunction } from 'i18next';
import type { Course } from '@videoq/trpc';
import { ServerCourseDetailView } from './ServerCourseDetailView';
import { SessionAdmission } from './session-admission';
vi.unmock('react-router');
vi.mock('./course-chat-loader', () => ({ loadCourseChat: () => new Promise(() => {}) }));
const t = ((key: string) => key) as TFunction;
const course: Course = { id: 42, name: 'Original course', description: 'Overview', access_role: 'owner', display_order: 0, created_at: '2026-11-01', video_count: 0, videos: [] };
function setup(canManage = true) {
  const view = <SessionAdmission value={{ subject: '1', ready: true }}><ServerCourseDetailView subject="1" course={course} locale="en" canManage={canManage} snapshot="one" action="/selection" t={t}
    initial={{ kind: 'placeholder', playback: null, media: <p>Original placeholder</p>, heading: <h2>Player title</h2>, overview: <p>Original overview</p> }} /></SessionAdmission>;
  const router = createMemoryRouter([{ path: '/', element: view }]); return render(<RouterProvider router={router} />);
}
beforeEach(() => { localStorage.clear(); Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 }); });
it('composes the original desktop masthead, player, learning, chat and complete action menu', () => {
  const root = setup(); expect(screen.getByRole('heading', { name: 'Original course', level: 1 })).toBeInTheDocument();
  expect(screen.getByText('Original placeholder')).toBeInTheDocument(); expect(screen.getByText('Original overview')).toBeInTheDocument();
  expect(screen.getByLabelText('chat.placeholder')).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.manage' }));
  const menu = screen.getByRole('button', { name: 'videos.courseDetail.shareOpen' }).closest('ul')!;
  expect(within(menu).getAllByRole('button').map(button => button.textContent)).toEqual(['videos.courseDetail.shareOpen', 'videos.courseMembers.open', 'dashboard.button', 'videos.courseDetail.editTitle', 'videos.courseDetail.delete']);
  expect(root.container.querySelector('main')).toHaveClass('lg:grid-cols-[minmax(0,7fr)_minmax(22rem,3fr)]');
});
it('moves learning details into the original mobile tab and retains the player', async () => {
  setup(); const player = screen.getByText('Original placeholder');
  await act(async () => { Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 }); window.dispatchEvent(new Event('resize')); });
  fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.details' }));
  expect(screen.getByText('Original overview')).toBeInTheDocument(); expect(screen.getByText('Original placeholder')).toBe(player);
});
it('renders the member leave control and omits management and owner history', () => {
  setup(false); expect(screen.getByRole('button', { name: 'videos.courseDetail.leave' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'videos.courseDetail.manage' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'chat.history' })).not.toBeInTheDocument();
});
it('collapses the mobile player as soon as the prepared composer receives focus', () => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  setup();
  const toggle = screen.getByRole('button', { name: 'videos.shared.hidePlayer' });
  const player = document.getElementById(toggle.getAttribute('aria-controls')!)!;
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  fireEvent.focus(screen.getByLabelText('chat.placeholder'));
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(player).toHaveClass('hidden');
  expect(screen.getByText('Original placeholder')).toBeInTheDocument();
});

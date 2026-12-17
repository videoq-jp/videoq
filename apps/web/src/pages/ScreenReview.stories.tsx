import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import App from '@/App';
import { installUploadFixture } from '@mocks/videoUpload';
import { authFixtures } from '@fixtures/auth';
import { course, detailVideo, libraryVideos } from '@fixtures/detail';
import { tagPage } from '@fixtures/api';
import { landingCourse } from '@fixtures/landing';
import { pending, success, trpcQuery } from '@mocks/network';

// Full route previews cover the library and viewers as well as their surrounding
// navigation. Keep fixtures local so reviewing the UI never needs live accounts.
const page = <T,>(data: T[]) => ({ data, meta: { total: data.length, limit: 24, offset: 0 } });
const api = {
  auth: authFixtures.user,
  trpc: [
    trpcQuery('videos.list', success(page(libraryVideos))),
    trpcQuery('videos.get', success(detailVideo)),
    trpcQuery('videos.statusCounts', success({ total: 4, completed: 3, processing: 1, pending: 0, indexing: 0, uploading: 0, error: 0 })),
    trpcQuery('tags.list', success(tagPage)),
    trpcQuery('courses.list', success(page([{ ...course, access_role: 'owner' as const }]))),
    trpcQuery('courses.get', success(course)),
    trpcQuery('courses.shared', success({ ...landingCourse, videos: [{ ...landingCourse.videos[0], file: null }] })),
  ],
};
const meta = {
  title: 'Pages/Screen review', component: App,
  parameters: { layout: 'fullscreen', pathname: '/videos', api },
  beforeEach() { return installUploadFixture({}); },
  async play({ canvas }) {
    await expect(await canvas.findByRole('heading', { level: 1 }, { timeout: 15000 })).toBeVisible();
    await waitFor(() => expect(canvas.queryByRole('progressbar', { name: /読み込み中|Loading/i })).not.toBeInTheDocument(), { timeout: 15000 });
  },
} satisfies Meta<typeof App>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Library: Story = {};
export const Video: Story = { parameters: { pathname: '/videos/7' } };
export const Courses: Story = { parameters: { pathname: '/videos/courses' } };
export const Course: Story = { parameters: { pathname: '/videos/courses/42' } };
export const SharedCourse: Story = { parameters: { pathname: '/share/sample', api: { ...api, auth: authFixtures.loggedOut } } };
export const Trial: Story = { parameters: { pathname: '/try', api: { ...api, auth: authFixtures.loggedOut } } };
export const CourseMember: Story = {
  parameters: { pathname: '/videos/courses/42', api: { ...api, trpc: [...api.trpc.filter(mock => mock.path !== 'courses.get'), trpcQuery('courses.get', success({ ...course, access_role: 'member' }))] } },
};

// The four viewer screens share VIEWER_GRID_CLASS and VIEWER_PLAYER_FRAME_CLASS (layoutTokens.ts).
// At desktop width each must split 7fr / 3fr with a 22rem minimum side panel.
const desktop = { viewport: { value: 'desktop', isRotated: false } };
async function expectViewerGrid(canvasElement: HTMLElement) {
  const grid = await waitFor(() => {
    // eslint-disable-next-line no-restricted-syntax -- the viewer grid <main> and loading marker are found by computed style or data attribute for layout review
    const main = Array.from(canvasElement.querySelectorAll('main')).find(element => getComputedStyle(element).display === 'grid');
    if (!main) throw new Error('viewer grid is not rendered yet');
    return main;
  }, { timeout: 15000 });
  const [player, panel] = getComputedStyle(grid).gridTemplateColumns.split(' ').map(parseFloat);
  await expect(player + panel).toBeCloseTo(grid.clientWidth, 0);
  await expect(panel).toBeGreaterThanOrEqual(22 * 16);
  await expect(player / panel).toBeCloseTo(7 / 3, 1);
}
export const VideoViewerLayout: Story = {
  globals: desktop, parameters: { pathname: '/videos/7' },
  async play({ canvasElement }) { await expectViewerGrid(canvasElement); },
};
export const CourseViewerLayout: Story = {
  globals: desktop, parameters: { pathname: '/videos/courses/42' },
  async play({ canvasElement }) { await expectViewerGrid(canvasElement); },
};
export const SharedViewerLayout: Story = {
  globals: desktop, parameters: { pathname: '/share/sample', api: { ...api, auth: authFixtures.loggedOut } },
  async play({ canvasElement }) { await expectViewerGrid(canvasElement); },
};
export const LoadingViewerLayout: Story = {
  globals: desktop,
  parameters: { pathname: '/videos/7', api: { ...api, trpc: [...api.trpc.filter(mock => mock.path !== 'videos.get'), trpcQuery('videos.get', pending())] } },
  async play({ canvasElement }) {
    // eslint-disable-next-line no-restricted-syntax -- the viewer grid <main> and loading marker are found by computed style or data attribute for layout review
    await waitFor(() => expect(canvasElement.querySelector('[data-player-loading]')).not.toBeNull(), { timeout: 15000 });
    await expectViewerGrid(canvasElement);
  },
};

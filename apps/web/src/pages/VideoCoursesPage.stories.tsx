import { uploadedVideo, youtubeVideo, mediaHandlers } from '../../.storybook/fixtures/videos';
import type { CourseListItem } from '@videoq/trpc';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import i18n from '@/i18n/config';
import { AppPageShell } from '@/components/layout/AppPageShell';
import VideoCoursesPage from './VideoCoursesPage';
import { authFixtures } from '../../.storybook/fixtures/auth';
import { course } from '../../.storybook/fixtures/detail';
import { success, pending, failure, trpcQuery, trpcMutation } from '../../.storybook/mocks/network';

const fixture = [{ ...course, access_role: 'owner' as const, id: 42, name: '線形代数入門' }, { ...course, access_role: 'owner' as const, id: 43, name: '微分積分入門', display_order: 1 }];
let courses: CourseListItem[] = [...fixture];
let result: string | undefined;
const meta = {
  title: 'Pages/Course ordering', component: VideoCoursesPage,
  render: () => <AppPageShell activePage="courses" variant="browse"><VideoCoursesPage /></AppPageShell>,
  parameters: { pathname: '/videos/courses', api: { auth: authFixtures.user, rest: mediaHandlers, trpc: [
    trpcQuery('courses.list', () => result === 'pending' ? pending() : result === 'error' ? failure('Course list unavailable') : success({ data: courses, meta: { total: courses.length, limit: 24, offset: 0 } })),
    trpcMutation('courses.reorder', ({ courseIds }) => {
      courses = [...courseIds.map(id => courses.find(course => course.id === id)!), ...courses.filter(course => !courseIds.includes(course.id))];
      return success({ courseIds });
    }),
  ] }, a11y: { test: 'error' } },
  beforeEach({ parameters, globals }) {
    result = parameters.result;
    const count = parameters.courseCount ?? 2;
    courses = Array.from({ length: count }, (_, i) => ({ ...fixture[i % 2], id: 42 + i, display_order: i,
      name: parameters.longText ? globals.locale === 'en' ? `Course ${i + 1}: Linear algebra and coordinate transformations with worked examples` : `講座${i + 1}：線形代数と座標変換を具体的な計算例から理解する長い講座名` : fixture[i % 2].name,
      description: parameters.longText ? 'VeryLongCourseDescriptionWithoutSpacesForOverflowChecks'.repeat(3) : fixture[i % 2].description,
      sharing_enabled: i % 3 === 0,
      preview_video: parameters.emptyPreview ? null : { id: i + 1, file: i % 2 ? uploadedVideo.file ?? null : null, source_type: i % 2 ? 'uploaded' as const : 'youtube' as const, youtube_video_id: i % 2 ? null : youtubeVideo.youtube_video_id ?? null },
      access_role: parameters.joined && i % 2 ? 'member' as const : 'owner' as const,
    }));
  },
} satisfies Meta<typeof VideoCoursesPage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const KeyboardReorder: Story = {
  async play({ canvas, canvasElement, userEvent }) {
    for (const summary of await canvas.findAllByText(i18n.t('videos.courses.orderOptions'))) await userEvent.click(summary);
    const handles = await canvas.findAllByRole('button', { name: i18n.t('videos.courses.dragHandle') });
    await expect(handles).toHaveLength(2);
    await expect(handles[0]).toHaveTextContent(i18n.t('videos.courses.dragHandle'));
    await expect(handles[0]).toHaveAccessibleDescription(i18n.t('videos.courses.dragInstructions'));
    await expect(handles[0].getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    await expect(handles[0].getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(handles[0]).toHaveAttribute('aria-roledescription', i18n.t('videos.courses.dragRole'));
    const live = () => canvasElement.ownerDocument.querySelector('[role="status"][aria-live="assertive"]');
    handles[0].focus();
    await userEvent.keyboard('{Tab}{Shift>}{Tab}{/Shift}');
    await expect(getComputedStyle(handles[0]).outline).toBe('rgb(0, 0, 0) solid 4px');
    await userEvent.keyboard(' ');
    await waitFor(() => expect(handles[0]).toHaveAttribute('aria-pressed', 'true'));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(live()).toHaveTextContent(i18n.t('videos.courses.dragCanceled', { name: fixture[0].name })));
    await expect(canvas.getAllByRole('button', { name: i18n.t('videos.courses.dragHandle') })[0]).toBe(handles[0]);
    const across = handles[1].getBoundingClientRect().left > handles[0].getBoundingClientRect().left;
    await userEvent.keyboard(' ');
    await waitFor(() => expect(handles[0]).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(live()).toHaveTextContent(i18n.t('videos.courses.dragStarted', { name: fixture[0].name })));
    await userEvent.keyboard(across ? '{ArrowRight}' : '{ArrowDown}');
    // Wait for the keyboard sensor's measured movement before dropping.
    await waitFor(async () => {
      const movement = new DOMMatrix(getComputedStyle(handles[1].closest('li')!).transform);
      await expect(Math.abs(movement.m41) + Math.abs(movement.m42)).toBeGreaterThan(1);
    });
    await userEvent.keyboard(' ');
    await waitFor(() => expect(canvas.getAllByRole('button', { name: i18n.t('videos.courses.dragHandle') })[1]).toBe(handles[0]));
    await waitFor(() => expect(handles[0]).toHaveAttribute('aria-disabled', 'false'));
    await waitFor(() => expect(live()).toHaveTextContent(i18n.t('videos.courses.dragDropped', { name: fixture[0].name })));
    await expect(handles[0]).toHaveFocus();
  },
};
export const Preview: Story = {};
export const Mobile: Story = { ...KeyboardReorder, globals: { locale: 'ja', viewport: { value: 'mobile', isRotated: false } } };
export const EnglishMobile: Story = { ...KeyboardReorder, globals: { locale: 'en', viewport: { value: 'mobile', isRotated: false } } };

export const ManyLongCourses: Story = { parameters: { courseCount: 30, longText: true } };
export const OwnedAndJoined: Story = { parameters: { courseCount: 6, joined: true } };
export const NoCourses: Story = { parameters: { courseCount: 0 } };
export const Loading: Story = { parameters: { result: 'pending' } };
export const Failed: Story = { parameters: { result: 'error' } };

export const MissingPreview: Story = { parameters: { emptyPreview: true } };

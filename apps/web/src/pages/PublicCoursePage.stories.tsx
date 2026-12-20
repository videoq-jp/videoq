import type { Meta, StoryObj } from '@storybook/react-vite';
import { Route, Routes } from 'react-router';
import { expect } from 'storybook/test';
import i18n from '@/i18n/config';
import { authFixtures } from '@fixtures/auth';
import { landingCourse, landingDemoEvents } from '@fixtures/landing';
import { createChatPanelMock } from '@mocks/chatPanel';
import { success, trpcQuery } from '@mocks/network';
import PublicCoursePage from './PublicCoursePage';

/** A public course (#2178): the shared viewer with the viewer notice and no community Q&A. */
const course = {
  ...landingCourse, access_role: 'public' as const, share_slug: null,
  videos: landingCourse.videos?.map(video => ({ ...video, file: null, description: '' })),
};

function PublicCourseRoute() {
  return (
    // Relative to the preview's router, which already strips the locale prefix.
    <Routes>
      <Route path="c/:slug" element={<PublicCoursePage />} />
    </Routes>
  );
}

const meta = {
  title: 'Pages/Public course', component: PublicCourseRoute,
  parameters: {
    layout: 'fullscreen', pathname: '/c/intro-ai',
    api: { auth: authFixtures.loggedOut, trpc: [trpcQuery('courses.shared', success(course))] },
    docs: { story: { inline: false } },
  },
  async beforeEach({ msw, parameters }) {
    const network = createChatPanelMock({ events: landingDemoEvents() }, parameters.api?.trpc);
    msw.use(...network.handlers);
    return () => network.dispose();
  },
  async play({ canvas }) {
    await expect(await canvas.findByText(i18n.t('publicCourse.notice.questions'))).toBeVisible();
    await expect(canvas.queryByRole('tab', { name: i18n.t('videos.shared.tabs.qa') })).not.toBeInTheDocument();
  },
} satisfies Meta<typeof PublicCourseRoute>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const EnglishMobile: Story = { globals: { locale: 'en', viewport: { value: 'mobile', isRotated: false } } };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import i18n from '@/i18n/config';
import { failure, success, trpcMutation, trpcQuery } from '@mocks/network';
import { PublicCourseDialog } from './PublicCourseDialog';

const label = (key: string) => i18n.t(`videos.publicCourse.${key}`);
const draft = { stage: 'allowlist' as const, public: null, failures: [] };
const published = {
  stage: 'allowlist' as const, failures: [],
  public: { slug: 'linear-algebra', status: 'published' as const, tier: 'third_party' as const, indexable: false, published_at: '2026-12-19T00:00:00.000Z', status_reason: '' },
};

const meta = {
  title: 'Video/PublicCourseDialog', component: PublicCourseDialog,
  args: { courseId: 7, isOpen: true, onOpenChange: fn() },
  parameters: { api: { trpc: [trpcQuery('publicCourses.status', success(draft)), trpcMutation('publicCourses.publish', success(published))] },
    docs: { story: { inline: false, height: '950px' } } },
} satisfies Meta<typeof PublicCourseDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A course that meets the conditions: choose the URL name and publish. */
export const Draft: Story = {
  async play({ canvasElement, userEvent }) {
    const dialog = within(within(canvasElement.ownerDocument.body).getByRole('dialog'));
    await userEvent.type(await dialog.findByLabelText(label('slugLabel')), 'linear-algebra');
    await userEvent.click(dialog.getByRole('button', { name: label('publish') }));
    await expect(await dialog.findByText(/\/c\/linear-algebra$/)).toBeVisible();
  },
};

export const Published: Story = {
  parameters: { api: { trpc: [trpcQuery('publicCourses.status', success(published))] } },
  async play({ canvasElement }) {
    const dialog = within(within(canvasElement.ownerDocument.body).getByRole('dialog'));
    await expect(await dialog.findByText(label('tierThirdParty'))).toBeVisible();
    await expect(dialog.getByRole('button', { name: label('unpublish') })).toBeVisible();
  },
};

/** Every unmet condition is listed so the owner can fix them in one pass. */
export const Ineligible: Story = {
  parameters: { api: { trpc: [trpcQuery('publicCourses.status', success({ ...draft, failures: [
    { code: 'PUBLISHER_NOT_ALLOWED' as const }, { code: 'NOT_YOUTUBE' as const, video_ids: [3, 4] }, { code: 'NOT_PUBLIC_ON_YOUTUBE' as const, video_ids: [5] },
  ] }))] } },
  async play({ canvasElement }) {
    const dialog = within(within(canvasElement.ownerDocument.body).getByRole('dialog'));
    await expect(await dialog.findByRole('alert')).toBeVisible();
  },
};

export const LoadFailed: Story = {
  parameters: { api: { trpc: [trpcQuery('publicCourses.status', failure())] } },
  async play({ canvasElement }) {
    const dialog = within(within(canvasElement.ownerDocument.body).getByRole('dialog'));
    await expect(await dialog.findByText(label('loadFailed'))).toBeVisible();
  },
};

export const EnglishMobile: Story = { globals: { locale: 'en', viewport: { value: 'mobile', isRotated: false } } };

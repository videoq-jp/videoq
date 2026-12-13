import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import i18n from '@/i18n/config';
import { DetailLoading } from './DetailLoading';

const meta = {
  title: 'Video/DetailLoading',
  component: DetailLoading,
  parameters: { layout: 'fullscreen', a11y: { test: 'error' } },
  args: { backHref: '/videos' },
} satisfies Meta<typeof DetailLoading>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  async play({ canvas }) {
    for (const indicator of canvas.getAllByRole('progressbar')) await expect(indicator).toBeVisible();
    await expect(canvas.queryByRole('link', { name: i18n.t('common.actions.backToList') })).not.toBeInTheDocument();
  },
};

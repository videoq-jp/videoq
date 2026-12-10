import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import i18n from '@/i18n/config';
import { analytics, emptyAnalytics, manyDays } from '../../../.storybook/fixtures/dashboard';
import { AnalyticsDashboard } from './AnalyticsDashboard';

const meta = {
  title: 'Dashboard/AnalyticsDashboard',
  component: AnalyticsDashboard,
  decorators: [(Story) => <div style={{ maxWidth: 1120, minHeight: 300 }}><Story /></div>],
  parameters: {
    docs: { description: { component: 'API接続なしで集計データを切り替えられるダッシュボード。質問の読み込みを再現し、空の場合は実際のDashboardEmptyStateを表示します。' } },
  },
  args: { data: analytics, isLoading: false },
} satisfies Meta<typeof AnalyticsDashboard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Typical: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(i18n.t('dashboard.totalQuestions', { count: 40 }))).toBeVisible();
    await expect(canvas.getByText(i18n.t('dashboard.dateRange', { first: '2026-09-01', last: '2026-09-07' }))).toBeVisible();
    await expect(await canvas.findAllByRole('application')).toHaveLength(2);
  },
};
export const Loading: Story = {
  args: { isLoading: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('progressbar', { name: i18n.t('common.messages.loading') })).toBeVisible();
    await expect(canvas.queryByRole('application')).not.toBeInTheDocument();
  },
};
export const NoQuestions: Story = {
  args: { data: emptyAnalytics },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: i18n.t('dashboard.empty.title') })).toBeVisible();
    await expect(canvas.getByText(i18n.t('dashboard.empty.description'))).toBeVisible();
    await expect(canvas.queryByRole('application')).not.toBeInTheDocument();
  },
};
export const MissingData: Story = { ...NoQuestions, args: { data: undefined } };
export const NoTimeSeries: Story = {
  args: { data: { ...analytics, time_series: [] } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading', { name: i18n.t('dashboard.timeSeries.title') })).not.toBeInTheDocument();
    await expect(await canvas.findAllByRole('application')).toHaveLength(1);
  },
};
export const MissingDateRange: Story = { args: { data: { ...analytics, summary: { ...analytics.summary, date_range: { first: null, last: null } } } } };
export const NinetyDays: Story = {
  args: {
    data: {
      summary: { total_questions: manyDays.reduce((total, day) => total + day.count, 0), date_range: { first: manyDays[0].date, last: manyDays.at(-1)!.date } },
      time_series: manyDays,
      feedback: { good: 120, bad: 5, none: manyDays.reduce((total, day) => total + day.count, 0) - 125,
        bad_reasons: { wrong_evidence: 2, not_answered: 1, incorrect: 1, other: 0, unspecified: 1 } },
    },
  },
};
export const JapaneseMobile: Story = {
  globals: { locale: 'ja', viewport: { value: 'mobile', isRotated: false } },
};
export const EnglishMobile: Story = {
  globals: { locale: 'en', viewport: { value: 'mobile', isRotated: false } },
};
export const EnglishEmpty: Story = {
  ...NoQuestions,
  globals: { locale: 'en', viewport: { value: 'mobile', isRotated: false } },
};

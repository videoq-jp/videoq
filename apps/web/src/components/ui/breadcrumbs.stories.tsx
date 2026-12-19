import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { BreadcrumbItem, BreadcrumbLink, BreadcrumbList, Breadcrumbs, BreadcrumbsLabel } from './breadcrumbs';

const meta = {
  title: 'UI/Breadcrumbs',
  component: Breadcrumbs,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          '現在地までの階層を示すパンくず。`nav` に `aria-label` を付け、現在のページは `BreadcrumbItem isCurrent`（`aria-current="page"`）にする。',
          '',
          '階層は `ol/li` ではなく文章の流れとして読み上げられる（`p` の中の `span`）。',
          '',
          '**使う場面**: 2 階層以上深い画面（講座 > 動画 など）で上位へ戻る手段を示す。**使わない場面**: 1 階層だけの画面、画面内の切替（Tabs を使う）、手順の進行（StepNavigation を使う）。',
        ].join('\n'),
      },
    },
  },
} satisfies Meta<typeof Breadcrumbs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => <Breadcrumbs aria-label="現在位置">
    <BreadcrumbsLabel className="sr-only">現在位置:</BreadcrumbsLabel>
    <BreadcrumbList>
      <BreadcrumbItem><BreadcrumbLink href="#home">ホーム</BreadcrumbLink></BreadcrumbItem>
      <BreadcrumbItem><BreadcrumbLink href="#courses">講座</BreadcrumbLink></BreadcrumbItem>
      <BreadcrumbItem isCurrent>線形代数の基礎</BreadcrumbItem>
    </BreadcrumbList>
  </Breadcrumbs>,
  async play({ canvas }) {
    const nav = canvas.getByRole('navigation', { name: '現在位置' });
    await expect(nav).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'ホーム' })).toHaveAttribute('href', '#home');
    await expect(canvas.getByRole('link', { name: '講座' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: '線形代数の基礎' })).not.toBeInTheDocument();
    await expect(canvas.getByText('線形代数の基礎')).toHaveAttribute('aria-current', 'page');
  },
};

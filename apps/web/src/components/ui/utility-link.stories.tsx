import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { UtilityLink } from './utility-link';

const meta = {
  title: 'UI/UtilityLink',
  component: UtilityLink,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          'フッターやヘッダーの補助リンク。本文中の `Link` より小さく、`target="_blank"` のときだけ外部リンクのアイコンを付ける。',
          '',
          '**使う場面**: 利用規約・お問い合わせなど、画面の主目的ではない移動。**使わない場面**: 本文中の参照（`Link`）、操作の実行（`Button`）。',
        ].join('\n'),
      },
    },
  },
  args: { href: '#terms', children: '利用規約' },
} satisfies Meta<typeof UtilityLink>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Internal: Story = {
  async play({ canvas }) {
    const link = canvas.getByRole('link', { name: '利用規約' });
    await expect(link).toHaveAttribute('href', '#terms');
    await expect(link).not.toHaveAttribute('target');
  },
};

export const External: Story = {
  args: { href: 'https://example.com/help', target: '_blank', rel: 'noopener noreferrer', children: 'ヘルプセンター' },
  async play({ canvas }) {
    const link = canvas.getByRole('link', { name: /ヘルプセンター/ });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  },
};

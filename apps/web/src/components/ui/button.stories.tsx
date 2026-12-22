import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { Button } from './button';

const meta = {
  title: 'UI/Button',
  component: Button,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          '操作を実行するボタン。移動だけなら `Link`（または `Button asChild` + リンク）を使う。',
          '',
          '- `solid`: その画面の主操作。1つの領域に1つだけ（保存、作成、送信）。',
          '- `outline`: 副操作（キャンセル、戻る、比較の選択肢）。',
          '- `text`: 行内の軽い操作（詳しく見る、編集を開く）。',
          '- size: 標準は `md`。ページ見出しの主操作は `lg`、表の行・ツールバーは `sm`/`xs`。',
          '',
          '**使わない場面**: 複数の `solid` を横に並べる、破壊的操作を確認なしで `solid` にする、状態の ON/OFF（`aria-pressed` か `Checkbox`、表示切替は `Tabs`）。',
        ].join('\n'),
      },
    },
  },
  args: { children: '講座を作成', onClick: fn() },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Solid: Story = { args: { variant: 'solid' } };
export const Outline: Story = { args: { variant: 'outline', children: 'キャンセル' } };
export const Text: Story = { args: { variant: 'text', children: '詳しく見る' } };
export const Sizes: Story = {
  render: args => <div className="flex flex-wrap items-center gap-4">
    {(['lg', 'md', 'sm', 'xs'] as const).map(size => <Button key={size} {...args} size={size}>{size}</Button>)}
  </div>,
};
export const Disabled: Story = { args: { disabled: true, children: '処理中' } };
/** aria-disabled keeps the button focusable and blocks clicks. */
export const AriaDisabled: Story = {
  args: { 'aria-disabled': true, children: '保存できません' },
  async play({ args, canvas, userEvent }) {
    const button = canvas.getByRole('button', { name: '保存できません' });
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};
export const KeyboardFocus: Story = {
  async play({ args, canvas, userEvent }) {
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: '講座を作成' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};

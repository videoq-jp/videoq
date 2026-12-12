import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { AlignLeft, Play } from 'lucide-react';
import { Tabs, type TabsVariant } from './tabs';

type Id = 'chat' | 'history' | 'overview';
const items = [
  { id: 'chat', label: 'チャット' },
  { id: 'history', label: '履歴' },
  { id: 'overview', label: '概要' },
] as const;

function Controlled({ variant, disabled }: { variant?: TabsVariant; disabled?: boolean }) {
  const [value, setValue] = useState<Id>('chat');
  return <div className="max-w-xl">
    <Tabs items={items} value={value} onChange={disabled ? undefined : setValue} label="表示の切替" idPrefix="story" variant={variant} disabled={disabled} />
    {items.map(item => <div key={item.id} role="tabpanel" id={`story-panel-${item.id}`} aria-labelledby={`story-tab-${item.id}`} hidden={item.id !== value} className="p-4">
      {item.label}の内容
    </div>)}
  </div>;
}

const meta = {
  title: 'UI/Tabs',
  component: Tabs,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          '同じ領域の中で表示を切り替える唯一のタブ部品（WAI-ARIA tabs パターン、自動選択）。左右キーで前後、Home/End で先頭/末尾へ移動し、同時に選択する。',
          '',
          '- `underline`: viewer のサイドパネル（講座の動画・AI・概要など）。',
          '- `stretch`: モバイルの viewer で「動画／文字起こし」を全幅で切り替える。',
          '- `text`: パネル内の小さな切替（チャット／履歴）。',
          '',
          '**使う場面**: 同じ画面内の兄弟パネルを切り替える。**使わない場面**: URL が変わる移動（ナビゲーションのリンクを使う）、絞り込みの ON/OFF（`aria-pressed` のボタンやチェックボックスを使う）、送信を伴う操作。',
        ].join('\n'),
      },
    },
  },
  args: { items, value: 'chat', label: '表示の切替', onChange: fn() },
} satisfies Meta<typeof Tabs<Id>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Underline: Story = { render: () => <Controlled variant="underline" /> };

function StretchExample() {
  const [value, setValue] = useState<'video' | 'transcript'>('video');
  return <div className="max-w-sm">
    <Tabs variant="stretch" label="動画と文字起こしの切替" value={value} onChange={setValue} items={[
      { id: 'video', icon: <Play className="h-4 w-4" aria-hidden="true" />, label: '動画' },
      { id: 'transcript', icon: <AlignLeft className="h-4 w-4" aria-hidden="true" />, label: '文字起こし' },
    ]} />
  </div>;
}

export const Stretch: Story = { render: () => <StretchExample /> };

export const Text: Story = { render: () => <Controlled variant="text" /> };

export const Disabled: Story = { render: () => <Controlled variant="text" disabled /> };

/** Keyboard: only the selected tab is in the tab order; arrows, Home and End move focus and selection. */
export const KeyboardNavigation: Story = {
  render: () => <Controlled />,
  async play({ canvas, userEvent }) {
    const [chat, history, overview] = canvas.getAllByRole('tab');
    await expect(canvas.getByRole('tablist', { name: '表示の切替' })).toBeVisible();
    await expect(chat).toHaveAttribute('aria-selected', 'true');
    await expect(history).toHaveAttribute('tabindex', '-1');

    await userEvent.tab();
    await expect(chat).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(history).toHaveFocus();
    await expect(history).toHaveAttribute('aria-selected', 'true');
    await expect(canvas.getByRole('tabpanel')).toHaveTextContent('履歴の内容');

    await userEvent.keyboard('{End}');
    await expect(overview).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(chat).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(overview).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Home}');
    await expect(chat).toHaveAttribute('aria-selected', 'true');
    await expect(chat).toHaveAttribute('aria-controls', 'story-panel-chat');
  },
};

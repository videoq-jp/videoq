import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { CloseIcon, HamburgerIcon, HamburgerMenuButton } from './hamburger-menu-button';

const meta = {
  title: 'UI/HamburgerMenuButton',
  component: HamburgerMenuButton,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          'モバイルのヘッダーでナビゲーションを開閉するボタン。アイコンは装飾なので、必ず見える文字（「メニュー」「閉じる」）を添え、開閉状態を `aria-expanded` で伝える。',
          '',
          '**使う場面**: 狭い画面でナビゲーションを折りたたむ。**使わない場面**: 広い画面で常時表示するナビゲーション、モーダルを閉じる操作（`DialogClose`）。',
        ].join('\n'),
      },
    },
  },
} satisfies Meta<typeof HamburgerMenuButton>;

export default meta;
type Story = StoryObj<typeof meta>;

function Toggle() {
  const [open, setOpen] = useState(false);
  return <HamburgerMenuButton aria-expanded={open} aria-controls="story-nav" onClick={() => setOpen(o => !o)}>
    {open ? <CloseIcon /> : <HamburgerIcon />}
    {open ? '閉じる' : 'メニュー'}
  </HamburgerMenuButton>;
}

export const Closed: Story = { render: () => <Toggle /> };

export const Toggling: Story = {
  render: () => <Toggle />,
  async play({ canvas, userEvent }) {
    const button = canvas.getByRole('button', { name: 'メニュー' });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    const close = canvas.getByRole('button', { name: '閉じる' });
    await expect(close).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(close);
    await expect(canvas.getByRole('button', { name: 'メニュー' })).toHaveAttribute('aria-expanded', 'false');
  },
};

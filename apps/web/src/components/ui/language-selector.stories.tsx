import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import {
  LanguageSelector,
  LanguageSelectorArrowIcon,
  LanguageSelectorButton,
  LanguageSelectorGlobeIcon,
  LanguageSelectorMenu,
  LanguageSelectorMenuItem,
} from './language-selector';

const meta = {
  title: 'UI/LanguageSelector',
  component: LanguageSelector,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          '表示言語の切替の見た目部品。ボタンと、言語ごとのリンクのメニューで構成する。現在の言語には `isCurrent`（`aria-current` とチェック表示）を付ける。',
          '',
          '開閉の制御はこの部品に含まれない（呼び出し側で表示・非表示とキー操作を実装する）。ここでは開いた状態を示す。',
          '',
          '**使う場面**: ヘッダーのような常設の言語切替。**使わない場面**: 設定画面の選択（`Select`）、通知の言語など保存を伴う選択。',
        ].join('\n'),
      },
    },
  },
} satisfies Meta<typeof LanguageSelector>;

export default meta;
type Story = StoryObj<typeof meta>;

function Open({ isCondensed }: { isCondensed?: boolean }) {
  return <LanguageSelector>
    <LanguageSelectorButton aria-expanded="true" aria-controls="story-lang-menu">
      <LanguageSelectorGlobeIcon />
      言語
      <LanguageSelectorArrowIcon />
    </LanguageSelectorButton>
    <LanguageSelectorMenu id="story-lang-menu" isCondensed={isCondensed} aria-label="言語の選択">
      <LanguageSelectorMenuItem href="#ja" lang="ja" isCurrent isCondensed={isCondensed}>日本語</LanguageSelectorMenuItem>
      <LanguageSelectorMenuItem href="#en" lang="en" isCondensed={isCondensed}>English</LanguageSelectorMenuItem>
    </LanguageSelectorMenu>
  </LanguageSelector>;
}

export const MenuOpen: Story = {
  render: () => <Open />,
  async play({ canvas }) {
    await expect(canvas.getByRole('button', { name: '言語' })).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('list', { name: '言語の選択' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: '日本語' })).toHaveAttribute('aria-current', 'true');
    await expect(canvas.getByRole('link', { name: 'English' })).not.toHaveAttribute('aria-current');
  },
};

export const Condensed: Story = { render: () => <Open isCondensed /> };

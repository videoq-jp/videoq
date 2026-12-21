import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { MenuList, MenuListItem, MenuListItemButton } from './menu-list';

const meta = {
  title: 'UI/MenuList',
  component: MenuList,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          '縦に並ぶ項目リスト。各項目は `MenuListItemButton`（操作）で、現在の項目は `current` で強調する。',
          '',
          '- `type="standard"`: 角丸の項目。サイドメニューなど余白のある場所。`indent` で階層を字下げ。',
          '- `type="box"`: 枠に沿って並べる項目。',
          '- `size`: `regular`（44px）/ `small`（36px）。',
          '',
          '**使う場面**: 同じ階層の項目から 1 つを選ぶ縦メニュー。**使わない場面**: 同一画面内のパネル切替（Tabs）、ページ遷移のリンク一覧（リンクを入れた `List`）。',
        ].join('\n'),
      },
    },
  },
} satisfies Meta<typeof MenuList>;

export default meta;
type Story = StoryObj<typeof meta>;

const labels = ['概要', '動画', 'タグ'] as const;

function Menu({ type, size }: { type: 'standard' | 'box'; size: 'regular' | 'small' }) {
  const [current, setCurrent] = useState<string>('概要');
  return <div className="w-60"><MenuList>
    {labels.map(label => <MenuListItem key={label}>
      <MenuListItemButton type={type} size={size} current={current === label} aria-current={current === label ? 'true' : undefined} onClick={() => setCurrent(label)}>{label}</MenuListItemButton>
    </MenuListItem>)}
  </MenuList></div>;
}

export const Standard: Story = { render: () => <Menu type="standard" size="regular" /> };
export const Box: Story = { render: () => <Menu type="box" size="regular" /> };
export const Small: Story = { render: () => <Menu type="standard" size="small" /> };

export const Indented: Story = {
  render: () => <div className="w-60"><MenuList>
    <MenuListItem><MenuListItemButton type="standard" size="regular">設定</MenuListItemButton></MenuListItem>
    <MenuListItem><MenuList indent={1}>
      <MenuListItem><MenuListItemButton type="standard" size="regular">アカウント</MenuListItemButton></MenuListItem>
    </MenuList></MenuListItem>
  </MenuList></div>,
};

export const Disabled: Story = {
  render: () => <div className="w-60"><MenuList>
    <MenuListItem><MenuListItemButton type="standard" size="regular" onClick={fn()}>利用できる項目</MenuListItemButton></MenuListItem>
    <MenuListItem><MenuListItemButton type="standard" size="regular" disabled>利用できない項目</MenuListItemButton></MenuListItem>
  </MenuList></div>,
  async play({ canvas }) {
    await expect(canvas.getByRole('button', { name: '利用できない項目' })).toBeDisabled();
  },
};

/** Clicking an item moves the current marker. */
export const SelectItem: Story = {
  render: () => <Menu type="standard" size="regular" />,
  async play({ canvas, userEvent }) {
    await expect(canvas.getByRole('list')).toBeVisible();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);
    await expect(canvas.getByRole('button', { name: '概要' })).toHaveAttribute('aria-current', 'true');
    await userEvent.click(canvas.getByRole('button', { name: '動画' }));
    await expect(canvas.getByRole('button', { name: '動画' })).toHaveAttribute('aria-current', 'true');
    await expect(canvas.getByRole('button', { name: '概要' })).not.toHaveAttribute('aria-current');
  },
};

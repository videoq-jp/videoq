import type { Meta, StoryObj } from '@storybook/react-vite';
import { NotificationBanner, NotificationBannerBody } from './notification-banner';

const types = ['info1', 'info2', 'success', 'warning', 'error'] as const;

const meta = {
  title: 'UI/NotificationBanner',
  component: NotificationBanner,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          '画面に残す通知。1行の結果・エラーはこの部品を包んだ `MessageAlert`（`components/common`）を使い、見出しと本文が要る通知だけこの部品を直接使う。',
          '',
          '- `standard`: フォームやページ上部の結果・エラー。',
          '- `color-chip`: ヘッダー下など、ページ全体に関わる告知。',
          '- type: `error`（操作を続けられない）、`warning`（確認が必要）、`success`（完了）、`info1`/`info2`（補足）。',
          '',
          '**使わない場面**: 数秒で消えてよい完了通知（toast を使う）、入力欄ごとのエラー（`ErrorText`）、確認を求める操作（Dialog）。',
        ].join('\n'),
      },
    },
  },
  args: { bannerStyle: 'standard', type: 'info1', title: 'お知らせ', children: null },
} satisfies Meta<typeof NotificationBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Standard: Story = {
  render: args => <div className="flex max-w-2xl flex-col gap-4">
    {types.map(type => <NotificationBanner key={type} {...args} type={type} title={`${type} の通知`} role={type === 'error' ? 'alert' : 'status'}>
      <NotificationBannerBody>本文は1〜2文にする。</NotificationBannerBody>
    </NotificationBanner>)}
  </div>,
};
export const ColorChip: Story = {
  args: { bannerStyle: 'color-chip', type: 'warning', title: 'メンテナンスのお知らせ' },
  render: args => <div className="max-w-2xl"><NotificationBanner {...args}><NotificationBannerBody>12月20日 2:00〜3:00 は動画の登録ができません。</NotificationBannerBody></NotificationBanner></div>,
};

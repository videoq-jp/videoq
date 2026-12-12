import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChipLabel } from './chip-label';
import { Divider } from './divider';
import { Heading, HeadingShoulder, HeadingTitle } from './heading';
import { Link } from './link';
import { List } from './list';
import { ProgressIndicator, ProgressIndicatorLinear, ProgressIndicatorSpinner } from './progress-indicator';

const meta = {
  title: 'UI/Content',
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          '文章と状態の表示に使う基本部品。',
          '',
          '- `Heading`: ページの h1 は `AppPageHeader` が出す。セクションは size `28`→`20`→`18` の順に下げ、level は文書構造に合わせる（見た目の大きさで level を選ばない）。',
          '- `ChipLabel`: 状態・分類の短いラベル（処理中、公開中）。クリックさせない。操作が要るならボタンにする。',
          '- `Link`: 移動。外部サイトには `icon` を付ける。操作の実行には使わない。',
          '- `List`: 箇条書き。手順は `marker="number"`。',
          '- `Divider`: 同じ領域の中の区切り。領域の境界は余白か枠線で示す。',
          '- `ProgressIndicator`: 進み具合が分かる処理は `ProgressIndicatorLinear` と value、分からない待ちは spinner。ページ全体の読み込みには使わず skeleton/loading 部品を使う。',
        ].join('\n'),
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Headings: Story = {
  render: () => <div className="flex flex-col gap-6">
    <Heading size="28"><HeadingTitle level="h2">セクション見出し（28）</HeadingTitle></Heading>
    <Heading size="20" hasChip><HeadingTitle level="h3">小見出し（20, chip）</HeadingTitle></Heading>
    <Heading size="18"><HeadingShoulder>講座</HeadingShoulder><HeadingTitle level="h4">パネル見出し（18）</HeadingTitle></Heading>
  </div>,
};
export const ChipLabels: Story = {
  render: () => <div className="flex flex-col gap-3">
    {(['text', 'outlined', 'filled-1', 'filled-2'] as const).map(variant => <div key={variant} className="flex flex-wrap gap-2">
      {(['gray', 'blue', 'green', 'yellow', 'red'] as const).map(color => <ChipLabel key={color} variant={variant} color={color}>{`${variant} ${color}`}</ChipLabel>)}
    </div>)}
  </div>,
};
export const Links: Story = {
  render: () => <div className="flex flex-col gap-3">
    <Link href="#pricing">料金プランを見る</Link>
    <Link href="https://www.digital.go.jp/" target="_blank" rel="noreferrer" icon={{ 'aria-label': '新しいタブで開きます' }}>デジタル庁</Link>
  </div>,
};
export const Lists: Story = {
  render: () => <div className="flex flex-col gap-6">
    <List spacing="8"><li>動画を追加する</li><li>講座にまとめる</li></List>
    <List spacing="8" marker="number"><li>動画を選ぶ</li><li>文字起こしを確認する</li><li>公開する</li></List>
  </div>,
};
export const Dividers: Story = {
  render: () => <div className="flex flex-col gap-4">
    <Divider color="gray-420" /><Divider color="gray-536" /><Divider color="black" />
  </div>,
};
export const Progress: Story = {
  render: () => <div className="flex max-w-md flex-col gap-6">
    <ProgressIndicator type="stacked" value={40} aria-label="アップロード中"><ProgressIndicatorLinear /></ProgressIndicator>
    <ProgressIndicator type="inlined" aria-label="読み込み中"><ProgressIndicatorSpinner size="sm" /></ProgressIndicator>
  </div>,
};

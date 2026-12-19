import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table';

const meta = {
  title: 'UI/Table',
  component: Table,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          '行と列で比較するデータの表。見出しセルは必ず `TableHead`（`th`）にし、表には `aria-label` か `caption` で名前を付ける。',
          '',
          '**使う場面**: 同じ項目を複数の行で比べる一覧（ユーザー、利用状況など）。**使わない場面**: レイアウト目的、項目が 1 つだけの一覧（`List`）、カード状に見せたい動画一覧（VideoCard）。',
        ].join('\n'),
      },
    },
  },
} satisfies Meta<typeof Table>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => <Table aria-label="ユーザー一覧">
    <TableHeader>
      <TableRow>
        <TableHead>名前</TableHead>
        <TableHead>権限</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow><TableCell>山田 太郎</TableCell><TableCell>管理者</TableCell></TableRow>
      <TableRow><TableCell>佐藤 花子</TableCell><TableCell>一般</TableCell></TableRow>
    </TableBody>
  </Table>,
  async play({ canvas }) {
    await expect(canvas.getByRole('table', { name: 'ユーザー一覧' })).toBeVisible();
    await expect(canvas.getAllByRole('columnheader')).toHaveLength(2);
    await expect(canvas.getAllByRole('row')).toHaveLength(3);
    await expect(canvas.getByRole('cell', { name: '佐藤 花子' })).toBeVisible();
  },
};

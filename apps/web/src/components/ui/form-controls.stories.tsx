import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Checkbox } from './checkbox';
import { ErrorText } from './error-text';
import { Input } from './input';
import { Label } from './label';
import { RequirementBadge } from './requirement-badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { SupportText } from './support-text';
import { Textarea } from './textarea';

/** Catalog of form primitives. Each story shows one component with its label, hint and error wiring. */
function Field({ id, label, hint, error, optional, children }: {
  id: string; label: string; hint?: string; error?: string; optional?: boolean; children: React.ReactNode;
}) {
  return <div className="flex max-w-md flex-col gap-2">
    <Label htmlFor={id}>{label} <RequirementBadge isOptional={optional}>{optional ? '任意' : '必須'}</RequirementBadge></Label>
    {hint && <SupportText id={`${id}-hint`}>{hint}</SupportText>}
    {children}
    {error && <ErrorText id={`${id}-error`}>{error}</ErrorText>}
  </div>;
}

const meta = {
  title: 'UI/Form controls',
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          '入力欄は必ず `Label` と組にする。補足は `SupportText`、検証エラーは `ErrorText` を `aria-describedby` でつなぎ、入力欄に `aria-invalid` を付ける。',
          '',
          '- `Input`: 1行の文字（placeholder は型で禁止。例はラベルか SupportText に書く）。blockSize は標準 `lg`、ツールバーの検索は `sm`。',
          '- `Textarea`: 複数行（説明文、文字起こし）。',
          '- `Select`: 5件以上の選択肢から1つ。4件以下で比較させたいときはラジオやボタンの組を検討する。',
          '- `Checkbox`: 独立した ON/OFF や同意。即時に反映される設定でも使える。',
          '- `RequirementBadge`: 必須/任意。フォーム内で少ない方だけに付けてもよい。',
          '',
          '**使わない場面**: placeholder だけでラベルの代わりにする、エラーを色だけで示す、送信前の通知に `ErrorText` を使う（ページ上部の通知は `MessageAlert`）。',
        ].join('\n'),
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const TextInput: Story = {
  render: () => <Field id="name" label="講座名" hint="受講者に表示されます。">
    <Input id="name" className="w-full" aria-describedby="name-hint" />
  </Field>,
};
export const InputSizes: Story = {
  render: () => <div className="flex max-w-md flex-col gap-3">
    {(['lg', 'md', 'sm'] as const).map(size => <Input key={size} blockSize={size} aria-label={`サイズ ${size}`} defaultValue={size} />)}
  </div>,
};
export const InputError: Story = {
  render: () => <Field id="invalid" label="講座名" error="講座名を入力してください。">
    <Input id="invalid" className="w-full" isError aria-describedby="invalid-error" />
  </Field>,
};
export const InputDisabled: Story = {
  render: () => <Field id="disabled" label="メールアドレス" optional>
    <Input id="disabled" className="w-full" disabled defaultValue="owner@example.com" />
  </Field>,
};
export const TextareaField: Story = {
  render: () => <Field id="description" label="講座の説明" optional>
    <Textarea id="description" rows={3} />
  </Field>,
  async play({ canvas, userEvent }) {
    const textarea = canvas.getByRole('textbox', { name: /講座の説明/ });
    await userEvent.type(textarea, '線形代数の基礎');
    await expect(textarea).toHaveValue('線形代数の基礎');
  },
};
export const SelectField: Story = {
  render: () => <Field id="type" label="教材の種類">
    <Select defaultValue="lectures">
      <SelectTrigger id="type"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="lectures">講義動画</SelectItem>
        <SelectItem value="training">研修動画</SelectItem>
      </SelectContent>
    </Select>
  </Field>,
};
export const CheckboxStates: Story = {
  render: () => <div className="flex flex-col gap-3">
    <div className="flex items-center gap-3"><Checkbox id="c1" /><Label htmlFor="c1" size="sm">未選択</Label></div>
    <div className="flex items-center gap-3"><Checkbox id="c2" defaultChecked /><Label htmlFor="c2" size="sm">選択済み</Label></div>
    <div className="flex items-center gap-3"><Checkbox id="c3" disabled /><Label htmlFor="c3" size="sm">無効</Label></div>
    <div className="flex items-center gap-3"><Checkbox id="c4" isError aria-invalid="true" /><Label htmlFor="c4" size="sm">エラー</Label></div>
  </div>,
  async play({ canvas, userEvent }) {
    const box = canvas.getByRole('checkbox', { name: '未選択' });
    await userEvent.click(box);
    await expect(box).toBeChecked();
  },
};

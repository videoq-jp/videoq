import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import {
  StepNavigation,
  StepNavigationDescription,
  StepNavigationList,
  StepNavigationNumber,
  StepNavigationStateIndicator,
  StepNavigationStep,
  StepNavigationStepHeader,
  StepNavigationTitle,
  type StepNavigationStepState,
} from './step-navigation';

const meta = {
  title: 'UI/StepNavigation',
  component: StepNavigation,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          '複数ステップの手順と現在位置を示す。現在のステップは `aria-current="step"`、状態は `state`（`reached` / `completed` / `editing` / `error` / `skipped`）で表し、色以外にアイコンと文字でも伝える。',
          '',
          '- `orientation`: `horizontal`（幅のある画面）/ `vertical`（狭い画面や長い説明）。',
          '- `size`: `normal` / `small`。',
          '- 戻れるステップは `StepNavigationStepHeader asChild` にリンクかボタンを渡す。',
          '',
          '**使う場面**: 順番のある 2 ステップ以上の入力・設定の進行表示。**使わない場面**: 順序のない切替（Tabs）、階層の現在地（Breadcrumbs）。',
        ].join('\n'),
      },
    },
  },
} satisfies Meta<typeof StepNavigation>;

export default meta;
type Story = StoryObj<typeof meta>;

type Step = { title: string; state: StepNavigationStepState; description?: string; current?: boolean; href?: string };

const steps: Step[] = [
  { title: '動画を選ぶ', state: 'completed', href: '#select' },
  { title: '内容を確認する', state: 'editing', current: true, description: '文字起こしを確認します。' },
  { title: '公開する', state: 'reached' },
];

function Steps({ items = steps, ...props }: { items?: Step[]; orientation?: 'horizontal' | 'vertical'; size?: 'normal' | 'small' }) {
  return <StepNavigation aria-label="登録の手順" {...props} role="navigation">
    <StepNavigationList>
      {items.map((step, index) => <StepNavigationStep key={step.title} state={step.state} first={index === 0} last={index === items.length - 1} aria-current={step.current ? 'step' : undefined}>
        <StepNavigationStepHeader srLabel="ステップ" {...(step.href ? { asChild: true } : {})}>
          {step.href ? <a href={step.href}>
            <StepNavigationNumber>{index + 1}</StepNavigationNumber>
            <StepNavigationStateIndicator state={step.state} completedLabel="完了" />
            <StepNavigationTitle>{step.title}</StepNavigationTitle>
          </a> : <>
            <StepNavigationNumber>{index + 1}</StepNavigationNumber>
            <StepNavigationStateIndicator state={step.state} completedLabel="完了" />
            <StepNavigationTitle>{step.title}</StepNavigationTitle>
          </>}
        </StepNavigationStepHeader>
        {step.description && <StepNavigationDescription>{step.description}</StepNavigationDescription>}
      </StepNavigationStep>)}
    </StepNavigationList>
  </StepNavigation>;
}

export const Horizontal: Story = {
  render: () => <Steps />,
  async play({ canvas }) {
    await expect(canvas.getByRole('navigation', { name: '登録の手順' })).toBeVisible();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);
    const current = canvas.getByRole('listitem', { current: 'step' });
    await expect(current).toHaveTextContent('内容を確認する');
    await expect(canvas.getByRole('link', { name: /動画を選ぶ/ })).toHaveAttribute('href', '#select');
    await expect(canvas.getByText('編集中')).toBeVisible();
  },
};

export const Vertical: Story = { render: () => <div className="max-w-md"><Steps orientation="vertical" /></div> };

export const Small: Story = { render: () => <Steps size="small" /> };

export const ErrorAndSkipped: Story = {
  render: () => <Steps items={[
    { title: '動画を選ぶ', state: 'completed', href: '#select' },
    { title: '任意の設定', state: 'skipped' },
    { title: '内容を確認する', state: 'error', current: true, description: '入力に誤りがあります。' },
  ]} />,
  async play({ canvas }) {
    await expect(canvas.getByText('エラー')).toBeVisible();
    await expect(canvas.getByText('スキップされました')).toBeInTheDocument();
  },
};

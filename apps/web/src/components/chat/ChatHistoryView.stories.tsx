import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import i18n from '@/i18n/config';
import { ChatHistoryView } from './ChatHistoryView';
import { citations, longAnswer, mathAnswer } from '@fixtures/chat';
import { englishAnswerData, englishQuestion, historyItem, mixedHistory } from '@fixtures/chatHistory';

const meta = {
  title: 'Chat/ChatHistoryView',
  component: ChatHistoryView,
  decorators: [(Story) => <div className="flex flex-col border border-solid-gray-200 bg-white" style={{ maxWidth: 800, height: 640 }}><Story /></div>],
  parameters: {
    docs: { description: { component: '日時と投稿者を固定した履歴。CSV出力中の表示を切り替えられます。CSV・引用の操作はActionsに記録し、ファイルの生成やAPI接続は行いません。' } },
  },
  args: {
    history: [historyItem],
    historyLoading: false,
    isExportingHistoryCsv: false,
    onExportHistoryCsv: fn().mockResolvedValue(undefined),
    onVideoNavigate: fn(),
  },
} satisfies Meta<typeof ChatHistoryView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {
  args: { history: null, historyLoading: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('progressbar', { name: i18n.t('common.messages.loading') })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'CSV' })).not.toBeInTheDocument();
    await expect(canvas.queryByText(i18n.t('chat.historyEmpty'))).not.toBeInTheDocument();
  },
};
export const Empty: Story = {
  args: { history: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(i18n.t('chat.historyEmpty'))).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'CSV' })).not.toBeInTheDocument();
  },
};
export const NullHistory: Story = { ...Empty, args: { history: null } };
export const MultipleItems: Story = { args: { history: mixedHistory } };
export const KnownAuthor: Story = {
  globals: { locale: 'ja' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(historyItem.asked_by!.username)).toBeVisible();
    await expect(canvas.getByText(historyItem.asked_by!.email)).toBeVisible();
    await expect(canvas.getByText(new Date(historyItem.created_at).toLocaleString('ja'))).toBeVisible();
  },
};
export const SharedLinkVisitor: Story = {
  args: { history: [{ ...historyItem, asked_by: null, is_shared_origin: true }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(i18n.t('chat.sharedLinkUser'))).toBeVisible();
    await expect(canvas.queryByText(historyItem.asked_by!.email)).not.toBeInTheDocument();
  },
};
export const LongQuestionAndAnswer: Story = {
  args: {
    history: [{
      ...historyItem,
      asked_by: { ...historyItem.asked_by!, email: 'hanako.yamada.linear-algebra.study-group@example.test' },
      question: '回転前後でベクトルの長さが変わらない理由を、講義の具体例と数式を使って説明してください。'.repeat(6),
      answer: { segments: [{ text: `${longAnswer}\n\n${mathAnswer}`, sourceIds: [] }], sources: [] },
    }],
  },
  globals: { viewport: { value: 'mobile', isRotated: false } },
};
export const ExportingCsv: Story = {
  args: { isExportingHistoryCsv: true },
  play: async ({ canvas, userEvent, args }) => {
    const csv = canvas.getByRole('button', { name: 'CSV' });
    // Citations render inside the lazy-loaded MessageBody; wait until the Suspense fallback is replaced.
    const citation = await canvas.findByRole('button', { name: `${citations[0].title} ${citations[0].start_time}` });
    await expect(csv).toBeDisabled();
    citation.focus();
    await userEvent.tab({ shift: true });
    await expect(csv).not.toHaveFocus();
    await expect(args.onExportHistoryCsv).not.toHaveBeenCalled();
  },
};
export const KeyboardExportAndCitation: Story = {
  play: async ({ canvas, userEvent, args }) => {
    // Citations render inside the lazy-loaded MessageBody; wait until the Suspense fallback is replaced.
    await canvas.findByRole('button', { name: `${citations[0].title} ${citations[0].start_time}` });
    const csv = canvas.getByRole('button', { name: 'CSV' });
    csv.focus();
    await expect(csv).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onExportHistoryCsv).toHaveBeenCalledTimes(1);
    await userEvent.tab();
    const citation = canvas.getByRole('button', { name: `${citations[0].title} ${citations[0].start_time}` });
    await expect(citation).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(args.onVideoNavigate).toHaveBeenCalledWith(7, '00:21:37');
  },
};
export const JapaneseMobile: Story = {
  args: { history: mixedHistory },
  globals: { locale: 'ja', viewport: { value: 'mobile', isRotated: false } },
};
export const EnglishMobile: Story = {
  args: {
    history: [{ ...historyItem, asked_by: null, is_shared_origin: true, question: englishQuestion, answer: englishAnswerData }],
  },
  globals: { locale: 'en', viewport: { value: 'mobile', isRotated: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Shared-link visitor')).toBeVisible();
    await expect(canvas.getByText(new Date(historyItem.created_at).toLocaleString('en'))).toBeVisible();
  },
};

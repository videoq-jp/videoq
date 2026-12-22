import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { Button } from './button';
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogScrollArea,
  useDialog,
} from './dialog';

const meta = {
  title: 'UI/Dialog',
  component: Dialog,
  parameters: {
    a11y: { test: 'error' },
    docs: {
      description: {
        component: [
          'ネイティブの `<dialog>`（`showModal()`）によるモーダル。`useDialog` が開閉・Esc・見出しへのフォーカス移動・`aria-labelledby` を扱う。',
          '',
          '- `scroll="inner"`: 本文だけをスクロール（`DialogScrollArea`）。`outer`: ダイアログ全体をスクロール。',
          '- `onRequestClose` で閉じる前に `preventDefault()` すると、未保存の確認などで閉じるのを止められる。',
          '- Select など portal で出る部品は `DialogPortalContext` の中に描画される。',
          '',
          '**使う場面**: 続行前に必ず応答が要る確認・短い入力。**使わない場面**: 一時的な通知（NotificationBanner）、長い手順（ページに分ける）。',
        ].join('\n'),
      },
    },
  },
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example({ scroll, preventClose }: { scroll?: 'inner' | 'outer'; preventClose?: boolean }) {
  const [open, setOpen] = useState(false);
  const { dialogProps, headingProps, closeButtonProps } = useDialog({
    open,
    onOpenChange: setOpen,
    onRequestClose: preventClose ? event => event.preventDefault() : undefined,
  });
  return <>
    <Button variant="solid" size="md" onClick={() => setOpen(true)}>削除の確認を開く</Button>
    <Dialog {...dialogProps} scroll={scroll} width="28rem">
      <DialogContent>
        <DialogHeader>
          <DialogHeading {...headingProps} tabIndex={-1}>動画を削除しますか</DialogHeading>
          <DialogClose {...closeButtonProps}>閉じる</DialogClose>
        </DialogHeader>
        {scroll === 'inner' ? <DialogScrollArea>
          {Array.from({ length: 12 }, (_, i) => <DialogBody key={i}>削除すると元に戻せません。（{i + 1}）</DialogBody>)}
        </DialogScrollArea> : <DialogBody>削除すると元に戻せません。</DialogBody>}
        <DialogActions>
          <Button variant="outline" size="md" onClick={() => setOpen(false)}>キャンセル</Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  </>;
}

/** Opens with focus on the heading; the native cancel request (Esc) and the close button both close it. Dispatching `cancel` stands in for the Esc key, as in the other dialog stories. */
export const OpenAndClose: Story = {
  render: () => <Example />,
  async play({ canvas, userEvent }) {
    const trigger = canvas.getByRole('button', { name: '削除の確認を開く' });
    await userEvent.click(trigger);
    const dialog = await canvas.findByRole('dialog', { name: '動画を削除しますか' });
    await expect(dialog).toBeVisible();
    await expect(canvas.getByRole('heading', { name: '動画を削除しますか' })).toHaveFocus();

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).not.toBeInTheDocument());

    await userEvent.click(trigger);
    await userEvent.click(await canvas.findByRole('button', { name: '閉じる' }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).not.toBeInTheDocument());
  },
};

export const InnerScroll: Story = { render: () => <Example scroll="inner" /> };

/** `onRequestClose` can veto closing (for example with unsaved input). */
export const CloseVetoed: Story = {
  render: () => <Example preventClose />,
  async play({ canvas, userEvent }) {
    await userEvent.click(canvas.getByRole('button', { name: '削除の確認を開く' }));
    await canvas.findByRole('dialog', { name: '動画を削除しますか' });
    canvas.getByRole('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
    await expect(canvas.getByRole('dialog', { name: '動画を削除しますか' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).not.toBeInTheDocument());
  },
};

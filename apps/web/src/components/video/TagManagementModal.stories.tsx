import { useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import i18n from '@/i18n/config';
import { Button } from '@/components/ui/button';
import { authFixtures } from '../../../.storybook/fixtures/auth';
import { tags, englishTags, longTag, manyTags } from '../../../.storybook/fixtures/tags';
import { failure, pending, success, trpcHandler, trpcMutation, trpcQuery } from '../../../.storybook/mocks/network';
import { TagManagementModal } from './TagManagementModal';

interface TagScenario { tags?: typeof tags; result?: 'pending' | 'error' | 'retry'; renameRetry?: boolean; renameErrorStatus?: 409 | 500; renamePending?: boolean; listResult?: 'pending' | 'error' | 'retry' | 'retry-pending' }
const deleteRequest = fn();
const renameRequest = fn();
const listRequest = fn();
const deleteError = 'タグを削除できませんでした / Failed to delete tag';

function TagManagementExample(args: ComponentProps<typeof TagManagementModal>) {
  const [open, setOpen] = useState(args.isOpen);
  return <>
    <Button onClick={() => setOpen(true)}>{i18n.t('tags.management.title')}</Button>
    <TagManagementModal {...args} isOpen={open} onClose={() => { args.onClose(); setOpen(false); }} />
  </>;
}

const meta = {
  title: 'Video/TagManagementModal',
  component: TagManagementModal,
  args: { isOpen: false, onClose: fn() },
  render: args => <TagManagementExample key={String(args.isOpen)} {...args} />,
  parameters: { api: { auth: authFixtures.user }, docs: { story: { inline: false, height: '900px' } } },
  beforeEach({ parameters, msw }) {
    const scenario: TagScenario = parameters.tagManagement ?? {};
    let rows = structuredClone(scenario.tags ?? tags);
    let attempts = 0;
    let renameAttempts = 0;
    let listAttempts = 0;
    deleteRequest.mockClear();
    renameRequest.mockClear();
    listRequest.mockClear();
    msw.use(trpcHandler([
      trpcQuery('tags.list', () => {
        listRequest(); listAttempts++;
        if (scenario.listResult === 'pending' || (scenario.listResult === 'retry-pending' && listAttempts > 1)) return pending();
        if (scenario.listResult === 'error' || ((scenario.listResult === 'retry' || scenario.listResult === 'retry-pending') && listAttempts === 1)) return failure('Tag catalog unavailable');
        return success({ data: rows, meta: { total: rows.length, limit: 100, offset: 0 } });
      }),
      trpcMutation('tags.update', input => {
        renameRequest(input);
        if (scenario.renamePending) return pending();
        if (scenario.renameRetry && ++renameAttempts === 1) return failure('Rename failed', scenario.renameErrorStatus ?? 500);
        const tag = rows.find(tag => tag.id === input.id);
        if (!tag) return failure('Tag not found');
        const updated = { ...tag, name: input.name ?? tag.name };
        rows = rows.map(row => row.id === tag.id ? updated : row);
        return success(updated);
      }),
      trpcMutation('tags.delete', input => {
        deleteRequest(input); attempts++;
        if (scenario.result === 'pending') return pending();
        if (scenario.result === 'error' || (scenario.result === 'retry' && attempts === 1)) return failure(deleteError);
        rows = rows.filter(tag => tag.id !== input.id);
        return success({ success: true as const });
      }),
    ]));
  },
  async play({ canvas, userEvent, args }) {
    const role = args.inline ? 'region' : 'dialog';
    if (!canvas.queryByRole(role)) await userEvent.click(canvas.getByRole('button', { name: i18n.t('tags.management.title') }));
    await expect(within(await canvas.findByRole(role)).getByRole('heading')).toHaveFocus();
  },
} satisfies Meta<typeof TagManagementModal>;
export default meta;
type Story = StoryObj<typeof meta>;
type Context = Parameters<NonNullable<Story['play']>>[0];

async function openList(context: Context, id = tags[0].id) {
  await meta.play(context);
  const dialog = within(context.canvas.getByRole(context.args.inline ? 'region' : 'dialog'));
  const remove = await dialog.findByTestId(`delete-tag-${id}`);
  if (context.args.inline) {
    await expect(remove.getBoundingClientRect().width).toBeGreaterThanOrEqual(80);
    await expect(remove.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  }
  return dialog;
}
async function confirmRow(context: Context, id = tags[0].id) {
  const dialog = await openList(context, id);
  await context.userEvent.click(dialog.getByTestId(`delete-tag-${id}`));
  return dialog;
}

export const List: Story = { async play(context) {
  const dialog = await openList(context);
  for (const tag of tags) await expect(dialog.getByText(tag.name)).toBeVisible();
} };
export const InlineCatalogLoading: Story = {
  args: { inline: true },
  parameters: { tagManagement: { listResult: 'pending' } satisfies TagScenario },
  async play(context) {
    await meta.play(context);
    const panel = within(context.canvas.getByRole('region'));
    const progress = await panel.findByRole('progressbar', { name: i18n.t('tagEditing:loadingCatalog') });
    await expect(progress).not.toHaveAttribute('aria-valuenow');
    await expect(progress.getAnimations({ subtree: true })).toHaveLength(0);
    await expect(panel.queryByText(i18n.t('tags.selector.noTags'))).not.toBeInTheDocument();
    await expect(panel.getByRole('button', { name: i18n.t('common.actions.close') })).toBeEnabled();
  },
};
export const InlineCatalogFailureRetry: Story = {
  args: { inline: true },
  parameters: { tagManagement: { listResult: 'retry' } satisfies TagScenario },
  async play(context) {
    await meta.play(context);
    const panel = within(context.canvas.getByRole('region'));
    await expect(await panel.findByRole('alert')).toHaveTextContent('Tag catalog unavailable');
    await expect(panel.queryByText(i18n.t('tags.selector.noTags'))).not.toBeInTheDocument();
    await context.userEvent.click(panel.getByRole('button', { name: i18n.t('tagEditing:retryCatalog') }));
    await expect(await panel.findByText(tags[0].name)).toBeVisible();
    await expect(panel.queryByRole('alert')).not.toBeInTheDocument();
    await expect(panel.getByRole('heading')).toHaveFocus();
    await expect(listRequest).toHaveBeenCalledTimes(2);
    await expect(deleteRequest).not.toHaveBeenCalled();
    await expect(renameRequest).not.toHaveBeenCalled();
  },
};
export const InlineCatalogFailureRetryEnglishMobile: Story = {
  ...InlineCatalogFailureRetry,
  globals: { locale: 'en', viewport: { value: 'mobile', isRotated: false } },
};
export const InlineCatalogRetryPending: Story = {
  args: { inline: true },
  parameters: { tagManagement: { listResult: 'retry-pending' } satisfies TagScenario },
  async play(context) {
    await meta.play(context);
    const panel = within(context.canvas.getByRole('region'));
    await panel.findByRole('alert');
    const retry = panel.getByRole('button', { name: i18n.t('tagEditing:retryCatalog') });
    await context.userEvent.click(retry);
    const progress = await panel.findByRole('progressbar', { name: i18n.t('tagEditing:loadingCatalog') });
    await expect(retry).toHaveAttribute('aria-disabled', 'true');
    await expect(retry).toHaveAttribute('aria-busy', 'true');
    await expect(retry).toHaveAccessibleDescription(i18n.t('tagEditing:loadingCatalog'));
    await expect(retry).toHaveFocus();
    await expect(progress.getAnimations({ subtree: true })).toHaveLength(0);
    await expect(panel.queryByText(i18n.t('tags.selector.noTags'))).not.toBeInTheDocument();
    await context.userEvent.keyboard('{Enter}');
    await expect(listRequest).toHaveBeenCalledTimes(2);
  },
};
export const InlineCatalogRetryFailed: Story = {
  args: { inline: true },
  parameters: { tagManagement: { listResult: 'error' } satisfies TagScenario },
  async play(context) {
    await meta.play(context);
    const panel = within(context.canvas.getByRole('region'));
    await panel.findByRole('alert');
    const retry = panel.getByRole('button', { name: i18n.t('tagEditing:retryCatalog') });
    await context.userEvent.click(retry);
    await waitFor(() => expect(listRequest).toHaveBeenCalledTimes(2));
    await expect(await panel.findByRole('alert')).toHaveTextContent('Tag catalog unavailable');
    await expect(retry).toHaveAttribute('aria-disabled', 'false');
    await expect(retry).toHaveFocus();
    await expect(panel.queryByText(i18n.t('tags.selector.noTags'))).not.toBeInTheDocument();
  },
};
export const Rename: Story = { async play(context) {
  const dialog = await openList(context);
  await context.userEvent.click(dialog.getByRole('button', { name: `${i18n.t('tagEditing:rename')}: ${tags[0].name}` }));
  const input = dialog.getByRole('textbox', { name: i18n.t('tags.create.nameLabel') });
  await context.userEvent.clear(input);
  await context.userEvent.type(input, 'Renamed fixture');
  await context.userEvent.click(dialog.getByRole('button', { name: i18n.t('common.actions.save') }));
  await waitFor(() => expect(dialog.getByRole('status')).toHaveTextContent(i18n.t('tagEditing:renameSaved')));
  await expect(dialog.getByText('Renamed fixture')).toBeVisible();
} };
export const InlineRenameValidationAndRetry: Story = {
  args: { inline: true },
  parameters: { tagManagement: { renameRetry: true } satisfies TagScenario },
  async play(context) {
    await meta.play(context);
    await expect(context.canvas.queryByRole('dialog')).not.toBeInTheDocument();
    const panel = within(context.canvas.getByRole('region'));
    await panel.findByText(tags[0].name);
    await context.userEvent.click(panel.getByRole('button', { name: `${i18n.t('tagEditing:rename')}: ${tags[0].name}` }));
    const input = panel.getByRole('textbox', { name: i18n.t('tags.create.nameLabel') });
    await expect(input).toHaveFocus();
    await expect(panel.getByRole('button', { name: i18n.t('common.actions.close') })).toHaveAccessibleDescription(i18n.t('tagEditing:finishRename'));
    const otherRename = panel.getByRole('button', { name: `${i18n.t('tagEditing:rename')}: ${tags[1].name}` });
    await expect(otherRename).toHaveAttribute('aria-disabled', 'true');
    await expect(otherRename).toHaveAccessibleDescription(i18n.t('tagEditing:finishRename'));
    const save = panel.getByRole('button', { name: i18n.t('common.actions.save') });
    await expect(input).toHaveAttribute('aria-required', 'true');
    await expect(input).toHaveAccessibleDescription(i18n.t('tags.create.nameHint'));
    await context.userEvent.clear(input);
    await context.userEvent.type(input, '   ');
    await expect(save).toBeEnabled();
    await context.userEvent.click(save);
    await expect(input).toHaveFocus();
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveAccessibleDescription(expect.stringContaining(i18n.t('tags.create.nameRequired')));
    await expect(panel.queryByRole('alert')).not.toBeInTheDocument();
    await expect(renameRequest).not.toHaveBeenCalled();
    await context.userEvent.clear(input);
    const overlong = 'あ'.repeat(52);
    await context.userEvent.paste(overlong);
    await expect(input).toHaveValue(overlong);
    await expect(input).not.toHaveAttribute('maxlength');
    const region = context.canvas.getByRole('region');
    await expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth);
    await context.userEvent.click(save);
    await expect(input).toHaveFocus();
    await expect(input).toHaveAccessibleDescription(expect.stringContaining(i18n.t('tags.create.nameTooLong', { max: 50, excess: 2 })));
    await expect(renameRequest).not.toHaveBeenCalled();
    await context.userEvent.clear(input);
    await context.userEvent.type(input, '  Renamed fixture  ');
    await context.userEvent.click(save);
    await expect(await panel.findByRole('alert')).toHaveTextContent(i18n.t(context.parameters.tagManagement?.renameErrorStatus === 409 ? 'tagEditing:renameConflict' : 'tagEditing:renameRetryError'));
    await expect(panel.getByRole('alert')).not.toHaveTextContent('Rename failed');
    await expect(input).toHaveValue('  Renamed fixture  ');
    await expect(panel.getByRole('img', { name: i18n.t('common.notificationTypes.error') })).toBeVisible();
    const savedName = context.parameters.tagManagement?.renameErrorStatus === 409 ? 'Available fixture' : 'Renamed fixture';
    if (savedName === 'Available fixture') { await context.userEvent.clear(input); await context.userEvent.type(input, savedName); }
    await context.userEvent.click(save);
    await waitFor(() => expect(panel.queryByRole('textbox')).not.toBeInTheDocument());
    await expect(panel.getByRole('status')).toHaveTextContent(i18n.t('tagEditing:renameSaved'));
    await expect(panel.getByText(savedName)).toBeVisible();
    await expect(renameRequest).toHaveBeenCalledTimes(2);
    await expect(renameRequest).toHaveBeenLastCalledWith({ id: tags[0].id, name: savedName });
    await expect(panel.getByRole('button', { name: `${i18n.t('tagEditing:rename')}: ${savedName}` })).toHaveFocus();
  },
};
export const InlineRenameValidationAndRetryEnglishMobile: Story = {
  ...InlineRenameValidationAndRetry,
  globals: { locale: 'en', viewport: { value: 'mobile', isRotated: false } },
};
export const InlineRenameCancel: Story = {
  args: { inline: true },
  async play(context) {
    await meta.play(context);
    const panel = within(context.canvas.getByRole('region'));
    const rename = await panel.findByRole('button', { name: `${i18n.t('tagEditing:rename')}: ${tags[0].name}` });
    await context.userEvent.click(rename);
    await context.userEvent.clear(panel.getByRole('textbox'));
    await context.userEvent.type(panel.getByRole('textbox'), 'Unsaved draft');
    await context.userEvent.click(panel.getByRole('button', { name: i18n.t('common.actions.cancel') }));
    await expect(panel.getByRole('button', { name: `${i18n.t('tagEditing:rename')}: ${tags[0].name}` })).toHaveFocus();
    await expect(renameRequest).not.toHaveBeenCalled();
    await expect(panel.getByText(tags[0].name)).toBeVisible();
    await expect(panel.getByRole('button', { name: i18n.t('common.actions.close') })).toBeEnabled();
  },
};
export const InlineRenameSaving: Story = {
  args: { inline: true },
  parameters: { tagManagement: { renamePending: true } satisfies TagScenario },
  async play(context) {
    await meta.play(context);
    const panel = within(context.canvas.getByRole('region'));
    await context.userEvent.click(await panel.findByRole('button', { name: `${i18n.t('tagEditing:rename')}: ${tags[0].name}` }));
    await context.userEvent.click(panel.getByRole('button', { name: i18n.t('common.actions.save') }));
    await waitFor(() => expect(renameRequest).toHaveBeenCalledTimes(1));
    for (const button of panel.getAllByRole('button')) {
      await expect(button).not.toBeDisabled();
      await expect(button).toHaveAttribute('aria-disabled', 'true');
      await expect(button).toHaveAccessibleDescription(i18n.t('tagEditing:waitForUpdate'));
    }
    await expect(panel.getByRole('textbox')).toHaveValue(tags[0].name);
    const input = panel.getByRole('textbox');
    await expect(input).toBeEnabled();
    await expect(input).toHaveAttribute('readonly');
    await expect(input).toHaveAccessibleDescription(expect.stringContaining(i18n.t('common.labels.savingReadOnly')));
    await context.userEvent.click(input);
    await expect(input).toHaveFocus();
    await context.userEvent.keyboard('changed{Enter}');
    await expect(input).toHaveValue(tags[0].name);
    await context.userEvent.tab();
    await expect(panel.getByRole('button', { name: i18n.t('common.actions.save') })).toHaveFocus();
    for (const button of panel.getAllByRole<HTMLButtonElement>('button')) {
      await expect(button.tabIndex).toBe(0);
      button.focus();
      await expect(button).toHaveFocus();
      button.click();
      await context.userEvent.keyboard('{Enter} ');
    }
    await expect(renameRequest).toHaveBeenCalledTimes(1);
    await expect(context.args.onClose).not.toHaveBeenCalled();
  },
};
export const InlineRenameFailureThenCancel: Story = {
  args: { inline: true },
  parameters: { tagManagement: { renameRetry: true } satisfies TagScenario },
  async play(context) {
    await meta.play(context);
    const panel = within(context.canvas.getByRole('region'));
    await context.userEvent.click(await panel.findByRole('button', { name: `${i18n.t('tagEditing:rename')}: ${tags[0].name}` }));
    await context.userEvent.clear(panel.getByRole('textbox'));
    await context.userEvent.type(panel.getByRole('textbox'), 'Unsaved failed change');
    await context.userEvent.click(panel.getByRole('button', { name: i18n.t('common.actions.save') }));
    await expect(await panel.findByRole('alert')).toHaveTextContent(i18n.t('tagEditing:renameRetryError'));
    await expect(panel.getByRole('alert')).not.toHaveTextContent('Rename failed');
    await context.userEvent.click(panel.getByRole('button', { name: i18n.t('common.actions.cancel') }));
    await expect(panel.queryByRole('alert')).not.toBeInTheDocument();
    await context.userEvent.click(panel.getByRole('button', { name: `${i18n.t('tagEditing:rename')}: ${tags[1].name}` }));
    await expect(panel.getByRole('textbox')).toHaveValue(tags[1].name);
    await expect(panel.queryByRole('alert')).not.toBeInTheDocument();
    await expect(renameRequest).toHaveBeenCalledTimes(1);
    await expect(deleteRequest).not.toHaveBeenCalled();
  },
};
export const Empty: Story = {
  parameters: { tagManagement: { tags: [] } satisfies TagScenario },
  async play(context) {
    await meta.play(context);
    await expect(await within(context.canvas.getByRole(context.args.inline ? 'region' : 'dialog')).findByText(i18n.t('tags.selector.noTags'))).toBeVisible();
  },
};
export const InlineEmpty: Story = { ...Empty, args: { inline: true } };
export const ManyTags: Story = {
  parameters: { tagManagement: { tags: manyTags } satisfies TagScenario },
  async play(context) {
    const dialog = await openList(context, manyTags[0].id);
    const last = dialog.getByTestId(`delete-tag-${manyTags.at(-1)!.id}`);
    last.scrollIntoView({ block: 'nearest' });
    await expect(last).toBeVisible();
  },
};
export const LongNamesMobile: Story = {
  globals: { viewport: { value: 'mobile', isRotated: false } },
  parameters: { tagManagement: { tags: [longTag, { ...tags[0], name: 'LectureNotesAndCollaborativeLearningWorkspaceWithExtendedProjectName' }] } satisfies TagScenario },
  async play(context) {
    const dialog = await openList(context, longTag.id);
    await context.userEvent.click(dialog.getByTestId(`delete-tag-${longTag.id}`));
    const content = context.canvas.getByRole(context.args.inline ? 'region' : 'dialog').querySelector('[data-slot="dialog-content"]')!;
    await expect(dialog.getByTestId(`confirm-delete-${longTag.id}`).getBoundingClientRect().right).toBeLessThanOrEqual(content.getBoundingClientRect().right);
    await expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth);
  },
};
export const InlineLongNamesMobile: Story = {
  ...LongNamesMobile,
  args: { inline: true },
  async play(context) {
    await LongNamesMobile.play!(context);
    const panel = context.canvas.getByRole('region');
    const labels = panel.querySelectorAll('[data-slot="chip-label"]');
    await expect(labels).toHaveLength(2);
    for (const label of labels) {
      await expect(getComputedStyle(label).fontSize).toBe('16px');
      await expect(getComputedStyle(label).lineHeight).toBe('27.2px');
    }
  },
};
export const EnglishMobile: Story = {
  globals: { locale: 'en', viewport: { value: 'mobile', isRotated: false } },
  parameters: { tagManagement: { tags: englishTags } satisfies TagScenario },
  async play(context) { await openList(context); },
};
export const DeleteConfirmation: Story = { async play(context) { await confirmRow(context); } };
export const CancelDeletion: Story = { async play(context) {
  const dialog = await confirmRow(context);
  await context.userEvent.click(dialog.getByTestId(`cancel-delete-${tags[0].id}`));
  await expect(deleteRequest).not.toHaveBeenCalled();
  await expect(dialog.getByTestId(`delete-tag-${tags[0].id}`)).toHaveFocus();
} };
export const Deleting: Story = {
  parameters: { tagManagement: { result: 'pending' } satisfies TagScenario },
  async play(context) {
    const dialog = await confirmRow(context);
    await context.userEvent.click(dialog.getByTestId(`confirm-delete-${tags[0].id}`));
    await waitFor(() => expect(dialog.getByTestId(`confirm-delete-${tags[0].id}`)).toHaveAttribute('aria-busy', 'true'));
    for (const button of dialog.getAllByRole('button')) await expect(button).toBeDisabled();
    context.canvas.getByRole('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
    await expect(context.canvas.getByRole('dialog')).toBeVisible();
    await expect(context.args.onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(deleteRequest).toHaveBeenCalledTimes(1));
  },
};
export const DeleteSucceeded: Story = { async play(context) {
  const dialog = await confirmRow(context);
  await context.userEvent.click(dialog.getByTestId(`confirm-delete-${tags[0].id}`));
  await waitFor(() => expect(dialog.queryByText(tags[0].name)).not.toBeInTheDocument());
  await expect(dialog.getByText(tags[1].name)).toBeVisible();
  await expect(deleteRequest).toHaveBeenCalledWith({ id: tags[0].id });
  await expect(dialog.getByRole('heading')).toHaveFocus();
} };
export const InlineDeleteSucceeded: Story = { ...DeleteSucceeded, args: { inline: true } };
export const InlineCancelDeletion: Story = { ...CancelDeletion, args: { inline: true } };
export const DeleteFailed: Story = {
  parameters: { tagManagement: { result: 'error' } satisfies TagScenario },
  async play(context) {
    const dialog = await confirmRow(context);
    await context.userEvent.click(dialog.getByTestId(`confirm-delete-${tags[0].id}`));
    await expect(await dialog.findByRole('alert')).toHaveTextContent(deleteError);
    await expect(dialog.getByTestId(`confirm-delete-${tags[0].id}`)).toBeEnabled();
    await expect(dialog.getByText(tags[0].name)).toBeVisible();
  },
};
export const FailureThenRetry: Story = {
  parameters: { tagManagement: { result: 'retry' } satisfies TagScenario },
  async play(context) {
    await DeleteFailed.play!(context);
    const dialog = within(context.canvas.getByRole('dialog'));
    await context.userEvent.click(dialog.getByTestId(`confirm-delete-${tags[0].id}`));
    await waitFor(() => expect(dialog.queryByText(tags[0].name)).not.toBeInTheDocument());
    await expect(dialog.queryByRole('alert')).not.toBeInTheDocument();
    await expect(deleteRequest).toHaveBeenCalledTimes(2);
  },
};
export const ErrorOutsideScrollArea: Story = {
  globals: { viewport: { value: 'mobile', isRotated: false } },
  parameters: { tagManagement: { tags: manyTags, result: 'error' } satisfies TagScenario },
  async play(context) {
    const id = manyTags.at(-1)!.id;
    const dialog = await confirmRow(context, id);
    await context.userEvent.click(dialog.getByTestId(`confirm-delete-${id}`));
    const alert = await dialog.findByRole('alert');
    const scroller = context.canvas.getByRole('dialog').querySelector('.overflow-y-auto')!;
    await expect(scroller).not.toContainElement(alert);
    await expect(scroller.scrollTop).toBeGreaterThan(0);
    await expect(alert.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
    await expect(alert.getBoundingClientRect().bottom).toBeLessThanOrEqual(context.canvasElement.ownerDocument.documentElement.clientHeight);
  },
};
export const KeyboardDeleteLastTag: Story = {
  parameters: { tagManagement: { tags: [tags[0]] } satisfies TagScenario },
  async play(context) {
    const dialog = await openList(context);
    await context.userEvent.tab();
    await expect(dialog.getByRole('button', { name: `${i18n.t('tagEditing:rename')}: ${tags[0].name}` })).toHaveFocus();
    await context.userEvent.tab();
    await expect(dialog.getByTestId(`delete-tag-${tags[0].id}`)).toHaveFocus();
    await context.userEvent.keyboard('{Enter}');
    await expect(dialog.getByTestId(`cancel-delete-${tags[0].id}`)).toHaveFocus();
    await context.userEvent.tab({ shift: true });
    await expect(dialog.getByTestId(`confirm-delete-${tags[0].id}`)).toHaveFocus();
    await context.userEvent.keyboard('{Enter}');
    await expect(await dialog.findByText(i18n.t('tags.selector.noTags'))).toBeVisible();
    await expect(dialog.getByRole('heading')).toHaveFocus();
  },
};
export const CloseAndReopen: Story = { async play(context) {
  const dialog = await confirmRow(context);
  await context.userEvent.click(dialog.getByRole('button', { name: i18n.t('common.actions.close') }));
  await expect(context.canvas.queryByRole('dialog')).not.toBeInTheDocument();
  await expect(context.canvas.getByRole('button', { name: i18n.t('tags.management.title') })).toHaveFocus();
  const reopened = await openList(context);
  await expect(reopened.queryByTestId(`confirm-delete-${tags[0].id}`)).not.toBeInTheDocument();
} };
export const EscapeRequest: Story = { async play(context) {
  await openList(context);
  context.canvas.getByRole('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
  await waitFor(() => expect(context.canvas.queryByRole('dialog')).not.toBeInTheDocument());
  await expect(context.args.onClose).toHaveBeenCalledTimes(1);
  await expect(context.canvas.getByRole('button', { name: i18n.t('tags.management.title') })).toHaveFocus();
} };

export const InlineRenameConflictThenRetry: Story = { ...InlineRenameValidationAndRetry, parameters: { tagManagement: { renameRetry: true, renameErrorStatus: 409 } satisfies TagScenario } };
export const InlineRenameConflictThenRetryEnglish: Story = { ...InlineRenameConflictThenRetry, globals: { locale: "en" } };

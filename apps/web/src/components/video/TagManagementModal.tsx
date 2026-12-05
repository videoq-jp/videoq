import { BrowseFormSurface } from './BrowseFormSurface';
import { BrowseProgress, BrowseProgressIcon } from './BrowseProgress';
import i18n from '@/i18n/config';
import enTagEditing from '@/i18n/locales/en/tagEditing.json';
import jaTagEditing from '@/i18n/locales/ja/tagEditing.json';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InlineSpinner } from '@/components/common/InlineSpinner';
import { ErrorMessage } from '@/components/auth/ErrorMessage';
import {
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  useDialog,
} from '@/components/ui/dialog';
import { useTags } from '@/hooks/useTags';
import { useRenameTag } from '@/hooks/useRenameTag';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SupportText } from '@/components/ui/support-text';
import { TagBadge } from '@/components/video/TagBadge';

// Keep editor-only copy out of the public-page translation bundle.
i18n.addResourceBundle('en', 'tagEditing', enTagEditing);
i18n.addResourceBundle('ja', 'tagEditing', jaTagEditing);

interface TagManagementModalProps {
  isOpen: boolean;
  inline?: boolean;
  onClose: () => void;
}

export function TagManagementModal({ isOpen, onClose, inline = false }: TagManagementModalProps) {
  const { t } = useTranslation();
  // Not `error`: handleDelete's catch clause would shadow it.
  const { tags, deleteTag, deletingTagId, error, isLoading, isFetching, loadError, refetch } = useTags({ enabled: isOpen });
  const { renameTag, isRenaming, error: renameError, errorCode: renameErrorCode, resetError: resetRenameError } = useRenameTag();
  const renameMessage = inline && renameError && (!renameErrorCode || ['UNKNOWN', 'INTERNAL_SERVER_ERROR', 'TIMEOUT', 'BAD_GATEWAY', 'SERVICE_UNAVAILABLE', 'GATEWAY_TIMEOUT'].includes(renameErrorCode))
    ? t('tagEditing:renameRetryError') : inline && renameError && renameErrorCode === 'CONFLICT'
      ? t('tagEditing:renameConflict') : renameError;
  const tagsError = error ?? renameMessage;
  const [renameId, setRenameId] = useState<number | null>(null);
  const [newName, setNewName] = useState('');
  const [nameError, setNameError] = useState(false);
  const renameInput = useRef<HTMLInputElement>(null);
  const renameForm = useRef<HTMLFormElement>(null);
  const renameButtons = useRef(new Map<number, HTMLButtonElement>());
  const previousRenameId = useRef<number | null>(null);
  const restoreRenameFocus = useRef(false);
  const stateHintId = useId();
  const catalogHintId = useId();
  const retryButton = useRef<HTMLButtonElement>(null);
  const [retryingCatalog, setRetryingCatalog] = useState(false);
  const showCatalogRetry = inline && (!!loadError || retryingCatalog);
  const catalogPending = isFetching || retryingCatalog;
  const [renamed, setRenamed] = useState(false);
  const busy = isRenaming || deletingTagId !== null;
  const isDeleting = deletingTagId !== null;
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const deleteButtons = useRef(new Map<number, HTMLButtonElement>());
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const previousConfirmId = useRef<number | null>(null);
  const deleteConfirmation = useRef<HTMLDivElement>(null);
  const restoreDeleteFocus = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const stateHint = inline ? busy ? t('tagEditing:waitForUpdate') : renameId !== null ? t('tagEditing:finishRename') : deleteConfirmId !== null ? t('tagEditing:finishDelete') : null : null;
  const hintFor = (disabled: boolean) => disabled && stateHint ? stateHintId : undefined;
  const buttonAvailability = (unavailable: boolean) => ({ disabled: !inline && unavailable, 'aria-disabled': inline && unavailable || undefined });
  const finishRename = () => {
    const active = document.activeElement;
    restoreRenameFocus.current = inline && (active === document.body || !!renameForm.current?.contains(active));
    resetRenameError();
    setRenameId(null);
  };
  const finishDelete = () => {
    const active = document.activeElement;
    restoreDeleteFocus.current = active === document.body || !!deleteConfirmation.current?.contains(active);
    setDeleteConfirmId(null);
  };

  useLayoutEffect(() => {
    if (!inline) return;
    if (renameId !== null) renameInput.current?.focus();
    else if (previousRenameId.current !== null && restoreRenameFocus.current) {
      renameButtons.current.get(previousRenameId.current)?.focus();
    }
    previousRenameId.current = renameId;
    restoreRenameFocus.current = false;
  }, [inline, renameId]);

  const dialog = useDialog({
    open: isOpen && !inline,
    onOpenChange: (open) => {
      if (!open) {
        dialog.dialogProps.ref.current?.close();
        setDeleteConfirmId(null);
        setRenameId(null);
        setRenamed(false);
        onClose();
      }
    },
    onRequestClose: (event) => {
      if (busy) event.preventDefault();
    },
  });

  useEffect(() => {
    if (deleteConfirmId !== null) cancelDeleteRef.current?.focus();
    else if (previousConfirmId.current !== null && (!inline || restoreDeleteFocus.current)) {
      const target = deleteButtons.current.get(previousConfirmId.current) ?? dialog.headingProps.ref.current;
      target?.focus();
    }
    previousConfirmId.current = deleteConfirmId;
    restoreDeleteFocus.current = false;
  }, [deleteConfirmId, dialog.headingProps.ref, inline]);

  useEffect(() => {
    if (tagsError && !isDeleting) {
      if (inline) errorRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
      else errorRef.current?.focus();
    }
  }, [tagsError, isDeleting, inline]);

  const handleDelete = async (id: number) => {
    try {
      await deleteTag(id);
      finishDelete();
    } catch (error) {
      console.error('Failed to delete tag:', error);
    }
  };
  const retryCatalog = async () => {
    if (catalogPending) return;
    setRetryingCatalog(true);
    try {
      const result = await refetch();
      if (result.isSuccess && (document.activeElement === retryButton.current || document.activeElement === document.body)) {
        dialog.headingProps.ref.current?.focus();
      }
    } finally {
      setRetryingCatalog(false);
    }
  };

  if (!isOpen) return null;

  return (
    <BrowseFormSurface inline={inline} dialog={dialog} width="min(28rem, 92vw)">
      <DialogContent className={inline ? "w-full min-w-0 shadow-none" : undefined}>
        <DialogHeader>
          <DialogHeading {...dialog.headingProps}>
            {t('tags.management.title', 'Tag Management')}
          </DialogHeading>
        </DialogHeader>

        <DialogBody>
          <p className="mb-4 text-std-17N-170 text-solid-gray-700">
            {t('tags.management.description', 'Review existing tags and remove tags you no longer need.')}
          </p>

          {renamed && <p role="status">{t('tagEditing:renameSaved')}</p>}
          {/* Outside the scrolling list on purpose: a failure on a tag further
              down would otherwise be reported off screen. */}
          {tagsError ? (
            <div ref={errorRef} tabIndex={-1} className="mb-4 focus-visible:outline-4 focus-visible:outline-black focus-visible:outline-offset-2">
              <ErrorMessage message={tagsError} iconLabel={inline ? t('common.notificationTypes.error') : undefined} />
            </div>
          ) : null}

          {showCatalogRetry && <div className="mb-4 space-y-2">
            <Button ref={retryButton} type="button" variant="outline" aria-disabled={catalogPending} aria-busy={catalogPending}
              aria-describedby={catalogPending ? catalogHintId : undefined} onClick={() => { void retryCatalog(); }}>
              {t('tagEditing:retryCatalog')}
            </Button>
            {catalogPending && <div id={catalogHintId}><BrowseProgress inline label={t('tagEditing:loadingCatalog')} /></div>}
          </div>}

          {stateHint && <SupportText id={stateHintId} className="mb-4">{stateHint}</SupportText>}
          <div className="max-h-[60vh] space-y-4 overflow-y-auto py-2">
            {inline && isLoading && tags.length === 0 ? (
              !showCatalogRetry && <BrowseProgress label={t('tagEditing:loadingCatalog')} />
            ) : tags.length === 0 ? inline && loadError ? null : (
              <div className="py-8 text-center text-std-17N-170 text-solid-gray-600">
                {t('tags.selector.noTags', 'No tags available')}
              </div>
            ) : (
              <div className="space-y-2">
                {tags.map((tag) => (
                  <div
                    key={tag.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-8 border border-solid-gray-200 bg-solid-gray-50 p-3"
                  >
                    <div className="flex min-w-0 flex-1 basis-40 items-center gap-2">
                      <TagBadge tag={tag} size="sm" className={inline ? 'text-std-16N-170' : undefined} />
                    </div>

                    {renameId === tag.id ? (
                      <form ref={renameForm} className="flex flex-wrap items-center gap-2" onSubmit={event => {
                        event.preventDefault();
                        if (busy) return;
                        if (!newName.trim() || (inline && newName.trim().length > 50)) {
                          if (inline) { setNameError(true); renameInput.current?.focus(); }
                          return;
                        }
                        setNameError(false);
                        setRenamed(false);
                        void renameTag(tag.id, newName.trim()).then(() => {
                          finishRename();
                          setRenamed(true);
                        }).catch(() => { /* useTags exposes the mutation error above. */ });
                      }}>
                        <div className={inline ? 'min-w-0 basis-full space-y-2' : 'contents'}>
                          {inline && <>
                            <Label htmlFor={`rename-tag-${tag.id}`}>{t('tags.create.nameLabel')}<span aria-hidden="true" className="ml-1 text-error-1">※{t('common.labels.required')}</span>{busy && <span className="ml-2">{t('common.labels.readOnly')}</span>}</Label>
                            <SupportText id={`rename-tag-${tag.id}-hint`}>{t('tags.create.nameHint')}</SupportText>
                          </>}
                          {inline && busy && <SupportText id={`rename-tag-${tag.id}-busy`}>{t('common.labels.savingReadOnly')}</SupportText>}
                          <Input id={`rename-tag-${tag.id}`} ref={renameInput} aria-label={inline ? undefined : t('tags.create.nameLabel')} aria-required={inline ? true : undefined} isError={inline && nameError} aria-describedby={inline ? `rename-tag-${tag.id}-hint${nameError ? ` rename-tag-${tag.id}-error` : ''}${busy ? ` rename-tag-${tag.id}-busy` : ''}` : undefined} value={newName} maxLength={inline ? undefined : 50} disabled={!inline && busy} readOnly={inline && busy} onChange={event => { setNewName(event.target.value); if (event.target.value.trim() && event.target.value.trim().length <= 50) setNameError(false); }} />
                          {inline && nameError && <p id={`rename-tag-${tag.id}-error`} className="text-std-16N-170 text-error-1">＊{newName.trim().length > 50 ? t('tags.create.nameTooLong', { max: 50, excess: newName.trim().length - 50 }) : t('tags.create.nameRequired')}</p>}
                        </div>
                        <Button type="submit" size="sm" {...buttonAvailability(busy || (!inline && !newName.trim()))} aria-describedby={hintFor(busy)} aria-busy={inline ? isRenaming : undefined}>{t('common.actions.save')}</Button>
                        <Button type="button" variant="text" size="sm" {...buttonAvailability(busy)} aria-describedby={hintFor(busy)} onClick={finishRename}>{t('common.actions.cancel')}</Button>
                      </form>
                    ) : <Button ref={node => { if (node) renameButtons.current.set(tag.id, node); else renameButtons.current.delete(tag.id); }} variant="text" size="sm" {...buttonAvailability(busy || deleteConfirmId !== null || (inline && renameId !== null))} aria-describedby={hintFor(busy || deleteConfirmId !== null || renameId !== null)} aria-label={`${t('tagEditing:rename')}: ${tag.name}`} onClick={() => { resetRenameError(); setRenameId(tag.id); setNewName(tag.name); setNameError(false); setRenamed(false); }}>{t('tagEditing:rename')}</Button>}
                    {deleteConfirmId === tag.id ? (
                      <div ref={deleteConfirmation} className="ml-auto flex shrink-0 items-center gap-2">
                        <Button
                          variant="solid"
                          size="sm"
                          className="whitespace-nowrap bg-error-1 hover:bg-red-1000 active:bg-red-1200"
                          onClick={() => { void handleDelete(tag.id); }}
                          {...buttonAvailability(busy || renameId !== null)}
                          aria-describedby={hintFor(busy || renameId !== null)}
                          aria-busy={deletingTagId === tag.id}
                          data-testid={`confirm-delete-${tag.id}`}
                        >
                          {deletingTagId === tag.id ? inline ? <BrowseProgressIcon className="h-4 w-4" /> : <InlineSpinner className="h-4 w-4" /> : null}
                          {t('common.actions.delete', 'Delete')}
                        </Button>
                        <Button
                          ref={cancelDeleteRef}
                          variant="text"
                          size="sm"
                          className="whitespace-nowrap"
                          onClick={finishDelete}
                          {...buttonAvailability(busy || renameId !== null)}
                          aria-describedby={hintFor(busy || renameId !== null)}
                          data-testid={`cancel-delete-${tag.id}`}
                        >
                          {t('common.actions.cancel', 'Cancel')}
                        </Button>
                      </div>
                    ) : (
                      <Button
                        ref={(node) => {
                          if (node) deleteButtons.current.set(tag.id, node);
                          else deleteButtons.current.delete(tag.id);
                        }}
                        variant="text"
                        size="sm"
                        className={inline ? 'min-h-11 text-solid-gray-600 hover:text-error-1' : 'min-w-9 px-2 text-solid-gray-600 hover:text-error-1'}
                        onClick={() => setDeleteConfirmId(tag.id)}
                        {...buttonAvailability(busy || renameId !== null)}
                        aria-describedby={hintFor(busy || renameId !== null)}
                        data-testid={`delete-tag-${tag.id}`}
                        aria-label={`${t('common.actions.delete', 'Delete')}: ${tag.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                        {inline && t('common.actions.delete', 'Delete')}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogBody>

        <DialogActions>
          <div className="flex justify-end gap-3">
            <Button variant="outline" {...dialog.closeButtonProps} {...buttonAvailability(busy || renameId !== null)} aria-describedby={hintFor(busy || renameId !== null)}>
              {t('common.actions.close', 'Close')}
            </Button>
          </div>
        </DialogActions>
      </DialogContent>
    </BrowseFormSurface>
  );
}

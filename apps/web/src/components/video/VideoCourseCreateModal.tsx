import { BrowseFormSurface } from './BrowseFormSurface';
import { MessageAlert } from '@/components/common/MessageAlert';
import { useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SupportText } from '@/components/ui/support-text';
import { Button } from '@/components/ui/button';
import { BrowseProgressIcon } from './BrowseProgress';
import {
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  useDialog,
} from '@/components/ui/dialog';
import { useTranslation } from 'react-i18next';
import { MAX_COURSE_NAME_LENGTH } from '@videoq/domain/course-name';

interface VideoCourseCreateModalProps {
  isOpen: boolean;
  inline?: boolean;
  onClose: () => void;
  onCreate: (name: string, description: string) => Promise<void>;
}

export function VideoCourseCreateModal({ isOpen, onClose, onCreate, inline = false }: VideoCourseCreateModalProps) {
  const { t } = useTranslation();
  const nameId = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const descriptionId = useId();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [nameError, setNameError] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const handleClose = () => {
    if (!isCreating) {
      // Restore native dialog focus before the parent can unmount it.
      dialog.dialogProps.ref.current?.close();
      setName('');
      setDescription('');
      setFormError(null);
      setNameError(false);
      onClose();
    }
  };

  const dialog = useDialog({
    open: isOpen && !inline,
    onOpenChange: (open) => {
      if (!open) handleClose();
    },
    onRequestClose: (event) => {
      if (isCreating) event.preventDefault();
    },
  });

  const handleCreate = async () => {
    if (isCreating) return;
    setFormError(null);
    if (!name.trim() || (inline && name.trim().length > MAX_COURSE_NAME_LENGTH)) {
      setNameError(true);
      nameInput.current?.focus();
      return;
    }
    setNameError(false);
    setIsCreating(true);
    try {
      await onCreate(name.trim(), description.trim());
      handleClose();
    } catch (err) {
      const msg = inline ? t('videos.courses.createRetryError')
        : err instanceof Error ? err.message : t('videos.courses.createError');
      setFormError(msg);
    } finally {
      setIsCreating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <BrowseFormSurface inline={inline} dialog={dialog} width="min(32rem, 92vw)" returnFocusSelector="[data-course-action=create]" onSubmit={inline ? event => { event.preventDefault(); void handleCreate(); } : undefined}>
      <DialogContent className={inline ? "w-full min-w-0 shadow-none" : undefined}>
        <DialogHeader>
          <DialogHeading {...dialog.headingProps}>
            {t('videos.courses.createTitle')}
          </DialogHeading>
        </DialogHeader>

        <DialogBody>
          <p className="mb-4 text-std-17N-170 text-solid-gray-700">
            {t('videos.courses.subtitle')}
          </p>

          <div className="space-y-4">
            {formError && (
              <MessageAlert type="error" iconLabel={t('common.notificationTypes.error')} message={formError} />
            )}

            <div className="space-y-1.5">
              <Label htmlFor={nameId} className="text-std-17B-170 text-solid-gray-700">
                {t('videos.courses.nameLabel')}
                <span aria-hidden="true" className="ml-1 text-error-1">※{t('common.labels.required')}</span>
                {inline && isCreating && <span className="ml-2">{t('common.labels.readOnly')}</span>}
              </Label>
              {inline && <SupportText id={nameId + '-hint'}>{t('videos.courses.nameHint', { max: MAX_COURSE_NAME_LENGTH })}</SupportText>}
              {inline && isCreating && <SupportText id={nameId + '-busy'}>{t('common.labels.savingReadOnly')}</SupportText>}
              <Input
                id={nameId}
                ref={nameInput}
                type="text"
                value={name}
                onChange={(e) => { setName(e.target.value); if (e.target.value.trim() && e.target.value.trim().length <= MAX_COURSE_NAME_LENGTH) setNameError(false); }}
                aria-required="true"
                isError={nameError}
                aria-describedby={`${nameId}-hint${nameError ? ` ${nameId}-error` : ''}${inline && isCreating ? ` ${nameId}-busy` : ''}`}
                disabled={!inline && isCreating}
                readOnly={inline && isCreating}
                autoFocus={!inline}
                className="w-full"
              />
              {!inline && <SupportText id={nameId + '-hint'}>{t('videos.courses.namePlaceholder')}</SupportText>}
              {nameError && <p id={nameId + '-error'} role={inline ? undefined : 'alert'} className="text-std-16N-170 text-error-1">＊{name.trim().length > MAX_COURSE_NAME_LENGTH ? t('videos.courses.nameTooLong', { max: MAX_COURSE_NAME_LENGTH, excess: name.trim().length - MAX_COURSE_NAME_LENGTH }) : t('videos.courses.nameRequired')}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={descriptionId} className="text-std-17B-170 text-solid-gray-700">
                {t('videos.courses.descriptionLabel')}
                <span className="ml-1 normal-case font-normal text-solid-gray-600">
                  ※{t('common.labels.optional')}
                </span>
                {inline && isCreating && <span className="ml-2">{t('common.labels.readOnly')}</span>}
              </Label>
              {inline && <SupportText id={descriptionId + '-hint'}>{t('videos.courses.descriptionHint')}</SupportText>}
              <Input
                id={descriptionId}
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                aria-describedby={`${descriptionId}-hint${inline && isCreating ? ` ${nameId}-busy` : ''}`}
                disabled={!inline && isCreating}
                readOnly={inline && isCreating}
                className="w-full"
              />
              {!inline && <SupportText id={descriptionId + '-hint'}>{t('videos.courses.descriptionPlaceholder')}</SupportText>}
            </div>
          </div>
        </DialogBody>

        <DialogActions>
          <div className="flex justify-end gap-3">
            <Button type="button" variant={inline ? "text" : "outline"} onClick={handleClose} disabled={!inline && isCreating} aria-disabled={inline && isCreating || undefined} aria-describedby={inline && isCreating ? `${nameId}-busy` : undefined}>
              {t('common.actions.cancel')}
            </Button>
            <Button type={inline ? 'submit' : 'button'} onClick={inline ? undefined : () => { void handleCreate(); }} disabled={!inline && isCreating} aria-disabled={inline && isCreating || undefined} aria-describedby={inline && isCreating ? `${nameId}-busy` : undefined} aria-busy={isCreating}>
              {isCreating ? (
                <span className="flex items-center justify-center">
                  <BrowseProgressIcon className="mr-2" />
                  {t('common.actions.creating')}
                </span>
              ) : (
                t('common.actions.create')
              )}
            </Button>
          </div>
        </DialogActions>
      </DialogContent>
    </BrowseFormSurface>
  );
}

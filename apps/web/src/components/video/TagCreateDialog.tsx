import { BrowseFormSurface } from './BrowseFormSurface';
import { BrowseProgressIcon } from './BrowseProgress';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ChipLabel } from '@/components/ui/chip-label';
import { MessageAlert } from '@/components/common/MessageAlert';
import { InlineSpinner } from '@/components/common/InlineSpinner';
import {
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  useDialog,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SupportText } from '@/components/ui/support-text';
import {
  DEFAULT_TAG_CHIP_COLOR,
  TAG_CHIP_COLORS,
  type TagChipColor,
} from '@/lib/tagColors';
import { cn } from '@/lib/digital-agency/cn';
import { useTranslation } from 'react-i18next';

interface TagCreateDialogProps {
  isOpen: boolean;
  inline?: boolean;
  onClose: () => void;
  onCreate: (name: string, color: string) => Promise<void>;
}

export function TagCreateDialog({ isOpen, onClose, onCreate, inline = false }: TagCreateDialogProps) {
  const { t } = useTranslation();
  const colorGroupId = useId();
  const [name, setName] = useState('');
  const [color, setColor] = useState<TagChipColor>(DEFAULT_TAG_CHIP_COLOR);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState(false);
  const [nameError, setNameError] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const errorNotice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (inline && createError) errorNotice.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [inline, createError]);

  const handleClose = () => {
    if (!isCreating) {
      // Restore native dialog focus before the parent can unmount it.
      dialog.dialogProps.ref.current?.close();
      setCreateError(false);
      setNameError(false);
      setName('');
      setColor(DEFAULT_TAG_CHIP_COLOR);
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
    setCreateError(false);
    if (!name.trim() || (inline && name.trim().length > 50)) {
      if (inline) { setNameError(true); nameInput.current?.focus(); }
      return;
    }
    setNameError(false);

    setIsCreating(true);
    try {
      await onCreate(name.trim(), color);
      setCreateError(false);
      setName('');
      setColor(DEFAULT_TAG_CHIP_COLOR);
      dialog.dialogProps.ref.current?.close();
      onClose();
    } catch {
      setCreateError(true);
    } finally {
      setIsCreating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <BrowseFormSurface inline={inline} dialog={dialog} width="min(32rem, 92vw)" onSubmit={inline ? event => { event.preventDefault(); void handleCreate(); } : undefined}>
      <DialogContent className={inline ? "w-full min-w-0 shadow-none" : undefined}>
        <DialogHeader>
          <DialogHeading {...dialog.headingProps}>
            {t('tags.create.title')}
          </DialogHeading>
        </DialogHeader>

        <DialogBody>
          <p className="mb-4 text-std-17N-170 text-solid-gray-700">
            {t('tags.create.description')}
          </p>

          {createError && <div ref={errorNotice}><MessageAlert type="error" iconLabel={t('common.notificationTypes.error')} className="mb-4" message={t('tags.create.failed')} /></div>}

          <div className="space-y-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="tag-name">{t('tags.create.nameLabel')}
                {inline && <span aria-hidden="true" className="ml-1 text-error-1">※{t('common.labels.required')}</span>}
                {inline && isCreating && <span className="ml-2">{t('common.labels.readOnly')}</span>}
              </Label>
              {inline && <SupportText id="tag-name-hint">{t('tags.create.nameHint')}</SupportText>}
              {inline && isCreating && <SupportText id="tag-name-busy">{t('common.labels.savingReadOnly')}</SupportText>}
              <Input
                id="tag-name"
                ref={nameInput}
                type="text"
                value={name}
                onChange={(e) => { setName(e.target.value); if (e.target.value.trim() && e.target.value.trim().length <= 50) setNameError(false); }}
                aria-required={inline ? true : undefined}
                isError={inline && nameError}
                aria-describedby={inline ? `tag-name-hint${nameError ? ' tag-name-error' : ''}${isCreating ? ' tag-name-busy' : ''}` : undefined}
                disabled={!inline && isCreating}
                readOnly={inline && isCreating}
                maxLength={inline ? undefined : 50}
                blockSize="md"
              />
              {inline && nameError && <p id="tag-name-error" className="text-std-16N-170 text-error-1">＊{name.trim().length > 50 ? t('tags.create.nameTooLong', { max: 50, excess: name.trim().length - 50 }) : t('tags.create.nameRequired')}</p>}
            </div>

            {inline ? <fieldset className="min-w-0">
              <legend className="text-std-16B-170">{t('tags.create.colorLabel')}</legend>
              <p id={`${colorGroupId}-hint`} className="text-std-16N-170">{t('tags.create.colorHint')}</p>
              {isCreating && <p id={`${colorGroupId}-busy`} className="text-std-16N-170">{t('tags.create.colorBusy')}</p>}
              {isCreating ? <p>{t(`tags.colors.${color}`)}</p> : <div className="flex flex-wrap gap-x-6 gap-y-1">
                {TAG_CHIP_COLORS.map((paletteColor) => <label key={paletteColor} className="flex min-h-11 min-w-11 cursor-pointer items-center gap-2 py-2 text-std-16N-170">
                  <input type="radio" name={colorGroupId} value={paletteColor} checked={color === paletteColor} onChange={() => setColor(paletteColor)} disabled={isCreating} aria-describedby={`${colorGroupId}-hint${isCreating ? ` ${colorGroupId}-busy` : ''}`} className="app-radio app-focus shrink-0" />
                  <span aria-hidden="true" className="size-4 shrink-0 rounded-full" style={{ backgroundColor: `var(--color-${paletteColor === 'gray' ? 'solid-gray-600' : `${paletteColor}-700`})` }} />
                  {t(`tags.colors.${paletteColor}`)}
                </label>)}
              </div>}
            </fieldset> : <div className="flex flex-col gap-2">
              <Label>{t('tags.create.colorLabel')}</Label>
              <div className="flex flex-wrap gap-2">
                {TAG_CHIP_COLORS.map((paletteColor) => (
                  <button
                    key={paletteColor}
                    type="button"
                    onClick={() => setColor(paletteColor)}
                    disabled={isCreating}
                    className={cn(
                      'app-focus inline-flex min-h-11 items-center rounded-8 disabled:cursor-not-allowed',
                      color === paletteColor
                        ? (isCreating ? 'ring-2 ring-solid-gray-300 ring-offset-2' : 'ring-2 ring-key-900 ring-offset-2')
                        : (isCreating ? '' : 'hover:bg-solid-gray-50'),
                    )}
                    aria-label={t('tags.create.selectColor', {
                      color: paletteColor,
                      defaultValue: `Select color ${paletteColor}`,
                    })}
                    aria-pressed={color === paletteColor}
                  >
                    <ChipLabel
                      variant="filled-1"
                      color={paletteColor}
                      className={cn('min-h-0 px-2.5 py-1 text-oln-14N-100', isCreating && 'border-solid-gray-300 bg-solid-gray-50 text-solid-gray-420 forced-colors:border-[GrayText] forced-colors:text-[GrayText]')}
                    >
                      {paletteColor}
                    </ChipLabel>
                  </button>
                ))}
              </div>
            </div>}

            <div className="flex flex-col gap-2">
              <Label>{t('tags.create.preview')}</Label>
              <div className="rounded-8 border border-solid-gray-300 bg-solid-gray-50 p-3">
                <ChipLabel variant="outlined" color={color} className="min-h-0">
                  {name || t('tags.create.previewPlaceholder')}
                </ChipLabel>
              </div>
            </div>
          </div>
        </DialogBody>

        <DialogActions>
          <div className="flex justify-end gap-3">
            <Button type="button" variant={inline ? "text" : "outline"} onClick={handleClose} disabled={!inline && isCreating} aria-disabled={inline && isCreating || undefined} aria-describedby={inline && isCreating ? 'tag-name-busy' : undefined}>
              {t('common.actions.cancel')}
            </Button>
            <Button type={inline ? 'submit' : 'button'} onClick={inline ? undefined : () => { void handleCreate(); }} disabled={!inline && (isCreating || !name.trim())} aria-disabled={inline && isCreating || undefined} aria-describedby={inline && isCreating ? 'tag-name-busy' : undefined} aria-busy={inline ? isCreating : undefined}>
              {isCreating ? (
                <span className="flex items-center justify-center">
                  {inline ? <BrowseProgressIcon className="mr-2" /> : <InlineSpinner className="mr-2" />}
                  {t('common.actions.creating', 'Creating...')}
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

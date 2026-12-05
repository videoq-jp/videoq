import { useTranslation } from 'react-i18next';
import type { Tag } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { ChipLabel } from '@/components/ui/chip-label';
import { Label } from '@/components/ui/label';
import { resolveTagChipColor } from '@/lib/tagColors';
import { cn } from '@/lib/digital-agency/cn';
import { useId, useRef, useState } from 'react';
import { BrowseProgress } from './BrowseProgress';
import { ErrorMessage } from '@/components/auth/ErrorMessage';
import { Checkbox } from '@/components/ui/checkbox';
import { SupportText } from '@/components/ui/support-text';

interface TagSelectorProps {
  tags: Tag[];
  selectedTagIds: number[];
  onToggle: (tagId: number) => void;
  onCreateNew?: () => void;
  disabled?: boolean;
  browse?: boolean;
  processing?: boolean;
  catalog?: { loading: boolean; error: string | null; retry: () => Promise<boolean> };
}

export function TagSelector({
  tags,
  selectedTagIds,
  onToggle,
  onCreateNew,
  disabled = false,
  browse = false,
  processing = false,
  catalog,
}: TagSelectorProps) {
  const { t } = useTranslation();
  const labelId = useId();
  const pendingId = useId();
  const group = useRef<HTMLDivElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const [retrying, setRetrying] = useState(false);
  const pending = !!catalog?.loading || retrying;
  const selectedTags = tags.filter(tag => selectedTagIds.includes(tag.id));
  const missingSelected = new Set(selectedTagIds).size - selectedTags.length;
  const retry = async () => {
    if (!catalog || pending) return;
    setRetrying(true);
    try {
      const succeeded = await catalog.retry();
      if (succeeded && (document.activeElement === retryButton.current || document.activeElement === document.body)) group.current?.focus();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div ref={group} role={browse ? 'group' : undefined} aria-labelledby={browse ? labelId : undefined} tabIndex={browse ? -1 : undefined} className={cn('space-y-1.5', browse && 'app-focus')}>
      <div className="flex items-center justify-between gap-3">
        <Label id={browse ? labelId : undefined} size="sm" className="text-solid-gray-700">
          {t('tags.selector.label')}
        </Label>
        {onCreateNew && !(browse && processing) && (
          <Button
            type="button"
            variant="text"
            size="xs"
            onClick={onCreateNew}
            disabled={disabled}
            className={browse ? 'min-h-11' : 'min-w-0 px-1'}
          >
            + {t('tags.selector.createNew')}
          </Button>
        )}
      </div>
      {catalog?.error && <ErrorMessage title={t('tags.selector.loadFailed')} message={catalog.error} iconLabel={t('common.notificationTypes.error')} />}
      {pending && <div id={pendingId}><BrowseProgress inline label={t('tags.selector.loading')} /></div>}
      {(catalog?.error || retrying) && <Button ref={retryButton} type="button" variant="outline" aria-disabled={pending} aria-busy={pending}
        aria-describedby={pending ? pendingId : undefined} onClick={() => { void retry(); }}>{t('tags.selector.retry')}</Button>}
      {browse && processing ? <div className="space-y-2 text-std-16N-170">
        <SupportText>{t('common.labels.uploadingReadOnly')}</SupportText>
        {selectedTags.length > 0 && <ul className="list-disc space-y-1 pl-6 [overflow-wrap:anywhere]">{selectedTags.map(tag => <li key={tag.id}>{tag.name}</li>)}</ul>}
        {selectedTagIds.length === 0 && <p>{t('tags.selector.noneSelected')}</p>}
        {missingSelected > 0 && <p>{t('tags.selector.selectedUnavailable', { count: missingSelected })}</p>}
      </div> : (tags.length > 0 || !(pending || catalog?.error)) && <div className={cn('flex flex-wrap gap-2 overflow-y-auto rounded-8 border border-solid-gray-300 bg-solid-gray-50 p-2', browse ? 'max-h-64' : 'max-h-40')}>
        {tags.length === 0 ? (
          <p className="text-std-17N-170 text-solid-gray-600">{t('tags.selector.noTags')}</p>
        ) : (
          tags.map((tag) => {
            const isSelected = selectedTagIds.includes(tag.id);
            if (browse) {
              const id = `${labelId}-tag-${tag.id}`;
              const color = resolveTagChipColor(tag.color);
              return <div key={tag.id} className="flex min-h-11 min-w-0 max-w-full items-start gap-2">
                <Checkbox id={id} size="lg" checked={isSelected} disabled={disabled} onCheckedChange={() => { if (!disabled) onToggle(tag.id); }} />
                <label htmlFor={id} className={cn('flex min-h-11 min-w-0 items-center gap-2 text-std-16N-170 [overflow-wrap:anywhere]', disabled ? 'text-solid-gray-600' : 'cursor-pointer text-solid-gray-800')}>
                  <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-solid-gray-600" style={{ backgroundColor: `var(--color-${color === 'gray' ? 'solid-gray-600' : `${color}-700`})` }} />
                  <span className="min-w-0">{tag.name}</span>
                </label>
              </div>;
            }
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => !disabled && onToggle(tag.id)}
                disabled={disabled}
                className={cn(
                  'rounded-8 transition-opacity focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-black focus-visible:ring-2 focus-visible:ring-yellow-300',
                  isSelected ? (disabled ? 'ring-2 ring-solid-gray-300 ring-offset-2' : 'ring-2 ring-key-900 ring-offset-2') : (disabled ? '' : 'hover:bg-solid-gray-50'),
                  disabled ? 'cursor-not-allowed' : 'cursor-pointer',
                )}
                aria-pressed={isSelected}
              >
                <ChipLabel
                  variant={isSelected ? 'filled-1' : 'outlined'}
                  color={resolveTagChipColor(tag.color)}
                  className={cn('min-h-0 text-oln-14N-100', disabled && 'border-solid-gray-300 bg-solid-gray-50 text-solid-gray-420 forced-colors:border-[GrayText] forced-colors:text-[GrayText]')}
                >
                  {tag.name}
                </ChipLabel>
              </button>
            );
          })
        )}
      </div>}
    </div>
  );
}

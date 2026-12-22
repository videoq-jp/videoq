import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TagBadgeView } from './TagBadgeView';

interface TagBadgeProps {
  tag: { id: number; name: string; color: string };
  onRemove?: (tagId: number) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function TagBadge({ tag, onRemove, size = 'md', className = '' }: TagBadgeProps) {
  const { t } = useTranslation();
  return (
    <TagBadgeView tag={tag} size={size} className={className}>
      {onRemove ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(tag.id);
          }}
          className="app-focus ml-1 inline-flex min-h-6 min-w-6 items-center justify-center rounded-4 hover:bg-solid-gray-50"
          aria-label={t('tags.removeLabel', { name: tag.name })}
        >
          <X className="h-3 w-3" />
        </button>
      ) : null}
    </TagBadgeView>
  );
}

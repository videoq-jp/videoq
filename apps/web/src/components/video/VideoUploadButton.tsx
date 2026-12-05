import { Button } from '@/components/ui/button';
import { BrowseProgressIcon } from './BrowseProgress';
import { useTranslation } from 'react-i18next';

interface VideoUploadButtonProps {
  inline?: boolean;
  unavailableDescriptionId?: string;
  isUploading: boolean;
  isCompressing?: boolean;
  compressionSelected?: boolean;
  progress?: number;
  disabled?: boolean;
  className?: string;
  variant?: 'solid' | 'outline';
  fullWidth?: boolean;
}

export function VideoUploadButton({
  inline = false,
  unavailableDescriptionId,
  isUploading,
  isCompressing = false,
  compressionSelected = false,
  progress = 0,
  disabled = false,
  className,
  variant = 'solid',
  fullWidth = false
}: VideoUploadButtonProps) {
  const { t } = useTranslation();

  return (
    <Button
      type="submit"
      disabled={!inline && (isUploading || disabled)}
      aria-disabled={inline && (isUploading || disabled) || undefined}
      aria-describedby={inline && (isUploading || disabled) ? unavailableDescriptionId : undefined}
      aria-busy={inline && isUploading || undefined}
      className={fullWidth ? `w-full ${className || ''}` : className}
      variant={variant}
    >
      {isUploading ? (
        <span className={fullWidth ? "flex items-center" : "flex items-center justify-center"}>
          <BrowseProgressIcon className="mr-2" />
          {isCompressing ? t('videos.upload.compression.compressingWithProgress', { percent: Math.round(progress) }) : progress > 0
            ? t('videos.upload.uploadingWithProgress', { percent: Math.round(progress) })
            : t('videos.upload.uploading')}
        </span>
      ) : (
        t(compressionSelected ? 'videos.upload.compression.submit' : 'videos.upload.upload')
      )}
    </Button>
  );
}

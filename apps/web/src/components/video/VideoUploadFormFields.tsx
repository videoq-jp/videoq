import { BrowseFormActions } from './BrowseFormActions';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RequirementBadge } from '@/components/ui/requirement-badge';
import { SupportText } from '@/components/ui/support-text';
import { MessageAlert } from '@/components/common/MessageAlert';
import { Button } from '@/components/ui/button';
import { BrowseProgress } from './BrowseProgress';
import { VideoUploadButton } from './VideoUploadButton';
import { useTranslation } from 'react-i18next';
import { VIDEO_UPLOAD_TYPES, TRANSCRIPTION_LANGUAGES, MAX_VIDEO_TITLE_LENGTH, type TranscriptionLanguage } from '@videoq/domain/video-upload';
import type { CompressionPreset } from '@/lib/videoCompression';
import { useId } from 'react';

const acceptedVideoTypes = Object.keys(VIDEO_UPLOAD_TYPES).join(',');

interface VideoUploadFormFieldsProps {
  inline?: boolean;
  fieldErrors?: Record<string, string>;
  selectedFileName?: string | null;
  transcriptionLanguage?: TranscriptionLanguage | 'auto';
  setTranscriptionLanguage?: (language: TranscriptionLanguage | 'auto') => void;
  title: string;
  description: string;
  isUploading: boolean;
  isCompressing?: boolean;
  compressionPreset?: CompressionPreset;
  compressionSupported?: boolean;
  setCompressionPreset?: (preset: CompressionPreset) => void;
  compressedSizes?: { before: number; after: number } | null;
  progress?: number;
  disabled?: boolean;
  error: string | null;
  errorParams?: Record<string, unknown>;
  warning?: string | null;
  success: boolean;
  setTitle: (title: string) => void;
  setDescription: (description: string) => void;
  handleFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  showCancelButton?: boolean;
  onCancel?: () => void;
  cancelButtonClassName?: string;
  hideButtons?: boolean;
  hideNotices?: boolean;
  renderButtons?: () => React.ReactNode;
}

export function VideoUploadFormFields({
  inline = false,
  fieldErrors = {},
  selectedFileName,
  transcriptionLanguage = 'auto',
  setTranscriptionLanguage,
  title,
  description,
  isUploading,
  isCompressing = false,
  compressionPreset = '1080p',
  compressionSupported = false,
  setCompressionPreset,
  compressedSizes,
  progress = 0,
  disabled = false,
  error,
  errorParams = {},
  warning = null,
  success,
  setTitle,
  setDescription,
  handleFileChange,
  showCancelButton = false,
  onCancel,
  cancelButtonClassName,
  hideButtons = false,
  hideNotices = false,
  renderButtons,
}: VideoUploadFormFieldsProps) {
  const { t } = useTranslation();
  const actionHintId = useId();
  const percent = Math.round(progress);
  const supportingTextClass = inline ? 'text-std-16N-170 text-solid-gray-700' : 'text-dns-14N-130 text-solid-gray-700';

  return (
    <>
      {inline && isUploading && <section aria-labelledby="upload-selected-file-label" className="space-y-2">
        <p id="upload-selected-file-label" className="font-bold">{t('videos.upload.fieldLabels.file')}</p>
        <p className="[overflow-wrap:anywhere]">{selectedFileName ?? t('common.notProvided')}</p>
        <SupportText>{t('common.labels.uploadingReadOnly')}</SupportText>
      </section>}
      <div hidden={inline && isUploading} className="flex flex-col gap-2 [&[hidden]]:hidden">
        <Label htmlFor="file">
          {t(inline ? 'videos.upload.fieldLabels.file' : 'videos.upload.fileLabel')}
          <RequirementBadge>{inline && '※'}{t('common.labels.required')}</RequirementBadge>
        </Label>
        {inline && <SupportText id="upload-file-hint">{t('videos.upload.fileHint', { formats: acceptedVideoTypes.replaceAll(',', ', ') })}</SupportText>}
        <Input
          id="file"
          type="file"
          accept={acceptedVideoTypes}
          onChange={handleFileChange}
          disabled={isUploading || disabled}
          required
          isError={inline && !!fieldErrors.file}
          aria-describedby={inline ? `upload-file-hint${fieldErrors.file ? ' upload-file-error' : ''}` : undefined}
        />
        {inline && fieldErrors.file && <p id="upload-file-error" className="text-std-16N-170 text-error-1">＊{fieldErrors.file}</p>}
      </div>

      {setTranscriptionLanguage && (inline && isUploading ? <section aria-labelledby="transcription-language-label" className="space-y-2">
        <p id="transcription-language-label" className="font-bold">{t('videos.upload.languageLabel')}</p>
        <p>{transcriptionLanguage === 'auto' ? t('videos.upload.languageAuto') : TRANSCRIPTION_LANGUAGES[transcriptionLanguage]}</p>
        <SupportText>{t('common.labels.uploadingReadOnly')}</SupportText>
      </section> : (
        <div className="flex flex-col gap-2">
          <Label htmlFor="transcription-language">{t('videos.upload.languageLabel')}</Label>
          <select id="transcription-language" name="transcription_language" value={transcriptionLanguage}
            onChange={event => {
              const value = event.currentTarget.value;
              if (value === 'auto' || Object.hasOwn(TRANSCRIPTION_LANGUAGES, value)) {
                setTranscriptionLanguage(value as TranscriptionLanguage | 'auto');
              }
            }}
            disabled={isUploading || disabled} aria-describedby="transcription-language-help"
            className="min-h-12 w-full min-w-0 rounded-8 border border-solid-gray-600 bg-white px-4 py-3 text-oln-16N-100 text-solid-gray-800 hover:border-black focus:outline focus:outline-4 focus:outline-black focus:outline-offset-2 focus:ring-2 focus:ring-yellow-300 disabled:bg-solid-gray-100 disabled:text-solid-gray-600">
            {Object.entries(TRANSCRIPTION_LANGUAGES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            <option value="auto">{t('videos.upload.languageAuto')}</option>
          </select>
          <p id="transcription-language-help" className={supportingTextClass}>{t('videos.upload.languageHelp')}</p>
        </div>
      ))}

      {setCompressionPreset && (
        <fieldset className="space-y-2" disabled={!inline && (isUploading || disabled)}>
          <legend className="font-bold">{t('videos.upload.compression.label')}</legend>
          {inline && (isUploading || !compressionSupported) ? <>
            <p>{t(`videos.upload.compression.presets.${compressionPreset}`)}</p>
            {isUploading && <SupportText>{t('common.labels.uploadingReadOnly')}</SupportText>}
          </> : (['1080p', '720p'] as const).map(preset => (
            <label key={preset} className="flex min-h-11 items-center gap-3 text-std-17N-170">
              <input type="radio" name="upload-compression" value={preset}
                checked={compressionPreset === preset}
                disabled={!compressionSupported || disabled}
                onChange={() => setCompressionPreset(preset)} className="app-radio app-focus" />
              <span>{t(`videos.upload.compression.presets.${preset}`)}</span>
            </label>
          ))}
          {!compressionSupported && <p className={supportingTextClass}>
            {t('videos.upload.compression.unsupported')}
          </p>}
        </fieldset>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="title">
          {t(inline ? 'videos.upload.fieldLabels.title' : 'videos.upload.titleLabel')}
          <RequirementBadge>{inline && '※'}{t('common.labels.required')}</RequirementBadge>
          {inline && isUploading && <span className="ml-2">{t('common.labels.readOnly')}</span>}
        </Label>
        {inline && <SupportText id="upload-title-hint">{t('videos.upload.titleHint', { max: MAX_VIDEO_TITLE_LENGTH })}</SupportText>}
        {inline && isUploading && <SupportText id="upload-metadata-busy">{t('common.labels.uploadingReadOnly')}</SupportText>}
        <Input
          id="title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={disabled || (!inline && isUploading)}
          readOnly={inline && isUploading}
          required
          isError={inline && !!fieldErrors.title}
          aria-describedby={inline ? `upload-title-hint${fieldErrors.title ? ' upload-title-error' : ''}${isUploading ? ' upload-metadata-busy' : ''}` : undefined}
        />
        {inline && fieldErrors.title && <p id="upload-title-error" className="text-std-16N-170 text-error-1">＊{fieldErrors.title}</p>}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="description">
          {t('videos.upload.descriptionLabel')}
          <RequirementBadge isOptional>{inline && '※'}{t('common.labels.optional')}</RequirementBadge>
          {inline && isUploading && <span className="ml-2">{t('common.labels.readOnly')}</span>}
        </Label>
        <Textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={disabled || (!inline && isUploading)}
          readOnly={inline && isUploading}
          aria-describedby={inline && isUploading ? 'upload-metadata-busy' : undefined}
          rows={inline ? 4 : undefined}
          className={inline ? 'min-h-[100px] resize-y' : 'min-h-[100px] resize-none'}
        />
      </div>

      {!hideNotices && (error === 'videos.upload.compression.canceled'
        ? <p role="status" className={supportingTextClass}>{t(error)}</p>
        : error && <MessageAlert type="error" iconLabel={t('common.notificationTypes.error')} message={t(error, { defaultValue: error, ...errorParams })} />)}
      {!hideNotices && warning && <MessageAlert type="warning" iconLabel={t('common.notificationTypes.warning')} role="status" message={t(warning, { defaultValue: warning })} />}
      {!hideNotices && success && <MessageAlert type="success" iconLabel={t('common.notificationTypes.success')} role="status" message={t('videos.upload.success')} />}
      {compressedSizes && <p role="status" className={supportingTextClass}>
        {t(compressedSizes.after < compressedSizes.before ? 'videos.upload.compression.saved' : 'videos.upload.compression.sizes', {
          before: (compressedSizes.before / 1024 ** 3).toFixed(2),
          after: (compressedSizes.after / 1024 ** 3).toFixed(2),
          percent: Math.round((1 - compressedSizes.after / compressedSizes.before) * 100),
        })}
      </p>}

      {isUploading && (percent > 0 || isCompressing) && (
        <BrowseProgress value={percent} label={t(isCompressing ? 'videos.upload.compression.compressing' : 'videos.upload.uploading')}>
          <span className={supportingTextClass}>{isCompressing ? `${t('videos.upload.compression.compressing')} ${percent}%` : `${percent}%`}</span>
        </BrowseProgress>
      )}

      {inline && !hideButtons && !renderButtons && (isUploading || (Boolean(setCompressionPreset) && !compressionSupported)) && <SupportText id={actionHintId}>{t(isUploading ? 'common.labels.uploadingReadOnly' : 'videos.upload.compression.unsupported')}</SupportText>}
      {!hideButtons && (
        renderButtons ? (
          renderButtons()
        ) : showCancelButton ? (
          <BrowseFormActions inline={inline} legacyClassName="flex gap-2" cancel={<Button
              type="button"
              variant={inline ? "text" : "outline"}
              onClick={onCancel}
              disabled={disabled || (!inline && isUploading)}
              aria-disabled={inline && isUploading || undefined}
              aria-describedby={inline && isUploading ? actionHintId : undefined}
              className={cancelButtonClassName}
            >
              {t('common.actions.cancel')}
            </Button>} action={<VideoUploadButton inline={inline && !disabled} unavailableDescriptionId={actionHintId} isUploading={isUploading} isCompressing={isCompressing} compressionSelected progress={progress} disabled={disabled || (Boolean(setCompressionPreset) && !compressionSupported)} fullWidth className="flex-1" />} />
        ) : (
          <VideoUploadButton inline={inline && !disabled} unavailableDescriptionId={actionHintId} isUploading={isUploading} isCompressing={isCompressing} compressionSelected progress={progress} disabled={disabled || (Boolean(setCompressionPreset) && !compressionSupported)} fullWidth />
        )
      )}
    </>
  );
}

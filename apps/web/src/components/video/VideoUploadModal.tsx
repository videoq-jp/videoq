import { BrowseFormActions } from './BrowseFormActions';
import { BrowseFormSurface } from './BrowseFormSurface';
import { features } from "@/lib/deployment";
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useVideoUpload } from '@/hooks/useVideoUpload';
import { Button } from '@/components/ui/button';
import {
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogScrollArea,
  useDialog,
} from '@/components/ui/dialog';
import { MessageAlert } from '@/components/common/MessageAlert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RequirementBadge } from '@/components/ui/requirement-badge';
import { Textarea } from '@/components/ui/textarea';
import { SupportText } from '@/components/ui/support-text';
import { MAX_VIDEO_TITLE_LENGTH } from '@videoq/domain/video-upload';
import { VideoUploadFormFields } from './VideoUploadFormFields';
import { VideoUploadButton } from './VideoUploadButton';
import { useTags } from '@/hooks/useTags';
import { TagSelector } from './TagSelector';
import { TagCreateDialog } from './TagCreateDialog';

interface VideoUploadModalProps {
  isOpen: boolean;
  inline?: boolean;
  onClose: () => void;
  /** null keeps the success result open until the user closes it. */
  autoCloseDelayMs?: number | null;
}

/**
 * Render a modal dialog for uploading a video with title, description, file selection,
 * tag selection, and tag creation.
 *
 * The modal disables closing while an upload is in progress and automatically closes 2 seconds
 * after a successful upload. The upload hook handles refreshing affected queries.
 */
export function VideoUploadModal({ isOpen, onClose, autoCloseDelayMs = 2000, inline = false }: VideoUploadModalProps) {
  const {
    selectedFileName,
    transcriptionLanguage,
    setTranscriptionLanguage,
    sourceMode,
    youtubeUrl,
    title,
    description,
    tagIds,
    isUploading,
    isCompressing,
    compressionPreset,
    compressionSupported,
    compressedSizes,
    setCompressionPreset,
    cancelCompression,
    progress,
    error,
    errorParams,
    warning,
    success,
    setTitle,
    setDescription,
    setYoutubeUrl,
    setSourceMode,
    setTagIds,
    handleFileChange,
    handleSubmit,
    reset,
  } = useVideoUpload({ inlineFeedback: inline });
  const { t } = useTranslation();
  const actionHintId = useId();
  const { tags, createTag, isLoading: tagsLoading, loadError: tagsLoadError, refetch: refetchTags } = useTags({ enabled: isOpen });
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const noticeRef = useRef<HTMLDivElement>(null);
  const clearTitleErrors = () => {
    setFieldErrors(current => {
      if (!current.title && !current['youtube-title']) return current;
      const next = { ...current }; delete next.title; delete next['youtube-title']; return next;
    });
  };

  useEffect(() => {
    if (isOpen && (error || warning || success)) {
      noticeRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    }
  }, [isOpen, error, warning, success]);

  const handleTagToggle = useCallback((tagId: number) => {
    setTagIds((prev: number[]) =>
      prev.includes(tagId) ? prev.filter((id: number) => id !== tagId) : [...prev, tagId]
    );
  }, [setTagIds]);

  const handleCreateTag = useCallback(async (name: string, color: string) => {
    await createTag(name, color);
  }, [createTag]);

  const dialog = useDialog({
    open: isOpen && !inline,
    onOpenChange: (open) => {
      if (!open) handleClose();
    },
    onRequestClose: (event) => {
      if (isUploading) event.preventDefault();
    },
  });

  const handleClose = useCallback(() => {
    if (!isUploading) {
      dialog.dialogProps.ref.current?.close();
      reset();
      setFieldErrors({});
      setIsCreateDialogOpen(false);
      onClose();
    }
  }, [isUploading, onClose, reset, dialog.dialogProps.ref]);

  useEffect(() => {
    if (isOpen && success && autoCloseDelayMs !== null) {
      const timer = setTimeout(() => {
        handleClose();
      }, autoCloseDelayMs);
      return () => clearTimeout(timer);
    }
  }, [isOpen, success, autoCloseDelayMs, handleClose]);

  if (!isOpen) return null;

  return (
    <>
      <BrowseFormSurface inline={inline} dialog={dialog} scroll="inner" width="min(36rem, 92vw)" returnFocusSelector="[data-library-action=upload]">
        <DialogContent className={inline ? "w-full min-w-0 shadow-none" : undefined}>
          <DialogHeader>
            <DialogHeading {...dialog.headingProps}>
              {t('videos.upload.title')}
            </DialogHeading>
          </DialogHeader>

          <form
            className="flex min-h-0 flex-col gap-4"
            onInvalid={inline ? event => {
              event.preventDefault();
              const input = event.target;
              if (!(input instanceof HTMLInputElement)) return;
              const key = input.id === 'file' ? 'noFile' : input.id === 'youtube_url' ? input.validity.valueMissing ? 'noYoutubeUrl' : 'urlFormat' : 'noTitle';
              setFieldErrors(current => ({ ...current, [input.id]: t(`videos.upload.validation.${key}`) }));
              event.currentTarget.querySelector<HTMLInputElement>(':invalid')?.focus();
            } : undefined}
            onChangeCapture={inline ? event => {
              const input = event.target;
              if (!(input instanceof HTMLInputElement)) return;
              if (input.id && input.validity?.valid) setFieldErrors(current => {
                if (!current[input.id]) return current;
                const next = { ...current }; delete next[input.id]; return next;
              });
            } : undefined}
            onSubmit={(e) => {
              if (inline && title.trim().length > MAX_VIDEO_TITLE_LENGTH) {
                e.preventDefault();
                const id = sourceMode === 'youtube' ? 'youtube-title' : 'title';
                setFieldErrors(current => ({ ...current, [id]: t('videos.upload.validation.titleTooLong', { max: MAX_VIDEO_TITLE_LENGTH, excess: title.trim().length - MAX_VIDEO_TITLE_LENGTH }) }));
                e.currentTarget.querySelector<HTMLInputElement>(`#${id}`)?.focus();
                return;
              }
              // The hook has already exposed mutation errors through `error`.
              void handleSubmit(e).catch(() => undefined);
            }}
          >
            <DialogScrollArea>
              <DialogBody>
                <p className="mb-4 text-std-17N-170 text-solid-gray-700">
                  {t('videos.upload.description')}
                </p>

                <div className="space-y-4">
                  {(error || warning || success) && <div ref={noticeRef} className="scroll-my-2 space-y-4">
                    {error === 'videos.upload.compression.canceled'
                      ? <p role="status" className="text-std-16N-170 text-solid-gray-700">{t(error)}</p>
                      : error && <MessageAlert type="error" iconLabel={t('common.notificationTypes.error')} message={t(error, { defaultValue: error, ...errorParams })} />}
                    {warning && <MessageAlert type="warning" iconLabel={t('common.notificationTypes.warning')} role="status" message={t(warning, { defaultValue: warning })} />}
                    {success && <MessageAlert type="success" iconLabel={t('common.notificationTypes.success')} role="status" message={t('videos.upload.success')} />}
                  </div>}
                  <div className="flex border-b border-solid-gray-420">
                    {(['file', ...(features.youtube ? ['youtube'] as const : [])] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        disabled={!inline && isUploading}
                        aria-disabled={inline && isUploading || undefined}
                        aria-describedby={inline && isUploading ? actionHintId : undefined}
                        aria-pressed={sourceMode === mode}
                        onClick={event => { if (inline && isUploading) { event.preventDefault(); return; } setSourceMode(mode); }}
                        className={`app-focus min-h-12 flex-1 px-3 py-2 text-oln-16B-100 transition-colors disabled:text-solid-gray-420 aria-disabled:text-solid-gray-420 aria-disabled:pointer-events-none ${
                          sourceMode === mode
                            ? 'border-b-2 border-key-900 text-key-900'
                            : 'text-solid-gray-700 hover:text-solid-gray-800'
                        }`}
                      >
                        {mode === 'file' ? t('videos.upload.modes.file') : t('videos.upload.modes.youtube')}
                      </button>
                    ))}
                  </div>

                  {sourceMode === 'file' ? (
                    <VideoUploadFormFields
                      inline={inline}
                      selectedFileName={selectedFileName}
                      fieldErrors={fieldErrors}
                      transcriptionLanguage={transcriptionLanguage}
                      setTranscriptionLanguage={setTranscriptionLanguage}
                      title={title}
                      description={description}
                      isUploading={isUploading}
                      isCompressing={isCompressing}
                      compressionPreset={compressionPreset}
                      compressionSupported={compressionSupported}
                      compressedSizes={compressedSizes}
                      setCompressionPreset={setCompressionPreset}
                      progress={progress}
                      error={error}
                      errorParams={errorParams}
                      warning={warning}
                      success={success}
                      setTitle={setTitle}
                      setDescription={setDescription}
                      handleFileChange={event => {
                        handleFileChange(event);
                        if (inline && event.target.files?.length) clearTitleErrors();
                      }}
                      hideButtons={true}
                      hideNotices
                    />
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-col gap-2">
                        <Label htmlFor="youtube_url">
                          {t('videos.upload.youtubeUrlLabel')}
                          <RequirementBadge>{inline && '※'}{t('common.labels.required')}</RequirementBadge>
                          {inline && isUploading && <span className="ml-2">{t('common.labels.readOnly')}</span>}
                        </Label>
                        {inline && <SupportText id="youtube-url-hint">{t('videos.upload.youtubeUrlHint')}</SupportText>}
                        {inline && isUploading && <SupportText id="youtube-metadata-busy">{t('common.labels.uploadingReadOnly')}</SupportText>}
                        <Input
                          id="youtube_url"
                          type="url"
                          value={youtubeUrl}
                          onChange={(e) => setYoutubeUrl(e.target.value)}
                          disabled={!inline && isUploading}
                          readOnly={inline && isUploading}
                          blockSize="md"
                          required
                          isError={inline && !!fieldErrors.youtube_url}
                          aria-describedby={inline ? `youtube-url-hint${fieldErrors.youtube_url ? ' youtube-url-error' : ''}${isUploading ? ' youtube-metadata-busy' : ''}` : undefined}
                        />
                        {inline && fieldErrors.youtube_url && <p id="youtube-url-error" className="text-std-16N-170 text-error-1">＊{fieldErrors.youtube_url}</p>}
                      </div>
                      <div className="flex flex-col gap-2">
                        <Label htmlFor="youtube-title">
                          {t(inline ? 'videos.upload.fieldLabels.title' : 'videos.upload.titleLabel')}
                          <RequirementBadge>{inline && '※'}{t('common.labels.required')}</RequirementBadge>
                          {inline && isUploading && <span className="ml-2">{t('common.labels.readOnly')}</span>}
                        </Label>
                        {inline && <SupportText id="youtube-title-hint">{t('videos.upload.titleHint', { max: MAX_VIDEO_TITLE_LENGTH })}</SupportText>}
                        <Input
                          id="youtube-title"
                          type="text"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          disabled={!inline && isUploading}
                          readOnly={inline && isUploading}
                          blockSize="md"
                          required
                          isError={inline && !!fieldErrors['youtube-title']}
                          aria-describedby={inline ? `youtube-title-hint${fieldErrors['youtube-title'] ? ' youtube-title-error' : ''}${isUploading ? ' youtube-metadata-busy' : ''}` : undefined}
                        />
                        {inline && fieldErrors['youtube-title'] && <p id="youtube-title-error" className="text-std-16N-170 text-error-1">＊{fieldErrors['youtube-title']}</p>}
                      </div>
                      <div className="flex flex-col gap-2">
                        <Label htmlFor="youtube-description">
                          {t('videos.upload.descriptionLabel')}
                          <RequirementBadge isOptional>{inline && '※'}{t('common.labels.optional')}</RequirementBadge>
                          {inline && isUploading && <span className="ml-2">{t('common.labels.readOnly')}</span>}
                        </Label>
                        <Textarea
                          id="youtube-description"
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          disabled={!inline && isUploading}
                          readOnly={inline && isUploading}
                          aria-describedby={inline && isUploading ? 'youtube-metadata-busy' : undefined}
                          rows={4}
                          className={inline ? 'resize-y' : 'resize-none'}
                        />
                      </div>
                    </div>
                  )}

                  <TagSelector
                    processing={inline && isUploading}
                    browse={inline}
                    catalog={inline ? { loading: tagsLoading, error: tagsLoadError, retry: async () => (await refetchTags()).isSuccess } : undefined}
                    tags={tags}
                    selectedTagIds={tagIds}
                    onToggle={handleTagToggle}
                    onCreateNew={() => setIsCreateDialogOpen(true)}
                    disabled={isUploading}
                  />
                </div>
              </DialogBody>
            </DialogScrollArea>

            <DialogActions>
              {inline && (isUploading || (sourceMode === 'file' && !compressionSupported)) && <SupportText id={actionHintId}>{t(isUploading ? 'common.labels.uploadingReadOnly' : 'videos.upload.compression.unsupported')}</SupportText>}
              <BrowseFormActions inline={inline} legacyClassName="flex flex-wrap justify-end gap-3" cancel={<Button type="button" variant={inline ? "text" : "outline"} onClick={isCompressing ? cancelCompression : handleClose} disabled={!inline && isUploading && !isCompressing} aria-disabled={inline && isUploading && !isCompressing || undefined} aria-describedby={inline && isUploading && !isCompressing ? actionHintId : undefined}>
                  {t(isCompressing ? 'videos.upload.compression.cancel' : 'common.actions.cancel')}
                </Button>} action={<VideoUploadButton variant={inline && isCreateDialogOpen ? "outline" : "solid"} inline={inline} unavailableDescriptionId={actionHintId} isUploading={isUploading} isCompressing={isCompressing}
                  disabled={sourceMode === 'file' && !compressionSupported} compressionSelected={sourceMode === 'file'} progress={progress} />} />
            </DialogActions>
          </form>
        </DialogContent>
      </BrowseFormSurface>

      <TagCreateDialog
        inline={inline}
        isOpen={isCreateDialogOpen}
        onClose={() => setIsCreateDialogOpen(false)}
        onCreate={handleCreateTag}
      />
    </>
  );
}

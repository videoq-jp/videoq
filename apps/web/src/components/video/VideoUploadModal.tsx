import { BrowseFormSurface } from './BrowseFormSurface';
import { features } from "@/lib/deployment";
import { useCallback, useEffect, useRef, useState } from 'react';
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
  } = useVideoUpload();
  const { t } = useTranslation();
  const { tags, createTag } = useTags({ enabled: isOpen });
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);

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
            onSubmit={(e) => {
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
                        disabled={isUploading}
                        aria-pressed={sourceMode === mode}
                        onClick={() => setSourceMode(mode)}
                        className={`app-focus min-h-12 flex-1 px-3 py-2 text-oln-16B-100 transition-colors disabled:text-solid-gray-420 ${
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
                      handleFileChange={handleFileChange}
                      hideButtons={true}
                      hideNotices
                    />
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-col gap-2">
                        <Label htmlFor="youtube_url">
                          {t('videos.upload.youtubeUrlLabel')}
                          <RequirementBadge>{t('common.labels.required')}</RequirementBadge>
                        </Label>
                        <Input
                          id="youtube_url"
                          type="url"
                          value={youtubeUrl}
                          onChange={(e) => setYoutubeUrl(e.target.value)}
                          disabled={isUploading}
                          blockSize="md"
                          required
                        />
                      </div>
                      <div className="flex flex-col gap-2">
                        <Label htmlFor="youtube-title">
                          {t('videos.upload.titleLabel')}
                          <RequirementBadge>{t('common.labels.required')}</RequirementBadge>
                        </Label>
                        <Input
                          id="youtube-title"
                          type="text"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          disabled={isUploading}
                          blockSize="md"
                          required
                        />
                      </div>
                      <div className="flex flex-col gap-2">
                        <Label htmlFor="youtube-description">
                          {t('videos.upload.descriptionLabel')}
                          <RequirementBadge isOptional>{t('common.labels.optional')}</RequirementBadge>
                        </Label>
                        <Textarea
                          id="youtube-description"
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          disabled={isUploading}
                          rows={4}
                          className="resize-none"
                        />
                      </div>
                    </div>
                  )}

                  <TagSelector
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
              <div className="flex flex-wrap justify-end gap-3">
                <Button type="button" variant="outline" onClick={isCompressing ? cancelCompression : handleClose} disabled={isUploading && !isCompressing}>
                  {t(isCompressing ? 'videos.upload.compression.cancel' : 'common.actions.cancel')}
                </Button>
                <VideoUploadButton isUploading={isUploading} isCompressing={isCompressing}
                  disabled={sourceMode === 'file' && !compressionSupported} compressionSelected={sourceMode === 'file'} progress={progress} />
              </div>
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

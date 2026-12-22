import type { TranscriptionLanguage } from '@videoq/domain/video-upload';
import { compressedUploadExceedsBudget, prepareVideoUpload, uploadCompressionBudget } from '@/application/video-upload';
import { useState, useCallback, useRef, useEffect, useMemo, useReducer } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';
import { getApiError } from '@/lib/api-error';
import { invalidateAfterVideoUpload } from '@/lib/cacheInvalidation';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/hooks/useAuth';
import { appTrpcClient } from '@/lib/trpc';
import { trackLandingEvent } from '@/lib/landingAnalytics';
import { compressVideo, supportsVideoCompression, type CompressionPreset } from '@/lib/videoCompression';
import {
  runUploadWorkflow,
  type PreparedUpload,
  type UploadSourceMode,
} from '@/lib/videoUpload';
import {
  compressionError,
  initialUploadState,
  uploadErrorMessage,
  uploadReducer,
  type UploadError,
} from '@/lib/videoUploadState';

interface UseVideoUploadReturn {
  transcriptionLanguage: TranscriptionLanguage | 'auto';
  setTranscriptionLanguage: (language: TranscriptionLanguage | 'auto') => void;
  sourceMode: UploadSourceMode;
  youtubeUrl: string;
  title: string;
  description: string;
  tagIds: number[];
  isUploading: boolean;
  isCompressing: boolean;
  compressionPreset: CompressionPreset;
  compressionSupported: boolean;
  compressedSizes: { before: number; after: number } | null;
  setCompressionPreset: (preset: CompressionPreset) => void;
  cancelCompression: () => void;
  progress: number;
  error: string | null;
  errorParams: Record<string, unknown>;
  warning: string | null;
  success: boolean;
  setTitle: (title: string) => void;
  setDescription: (description: string) => void;
  setYoutubeUrl: (url: string) => void;
  setSourceMode: (mode: UploadSourceMode) => void;
  setTagIds: React.Dispatch<React.SetStateAction<number[]>>;
  handleFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleSubmit: (e: React.FormEvent) => Promise<void>;
  reset: () => void;
}

interface RunUploadMutationVariables {
  upload: PreparedUpload;
  tagIds: number[];
}

export function useVideoUpload(): UseVideoUploadReturn {
  // Quota hints are only known for a loaded profile; the server enforces limits regardless.
  const auth = useAuth();
  const user = auth.status === 'authenticated' ? auth.user : undefined;
  const { i18n } = useTranslation();
  const locale = (i18n.resolvedLanguage ?? i18n.language).startsWith('en') ? 'en' : 'ja';
  const [languageOverride, setLanguageOverride] = useState<TranscriptionLanguage | 'auto' | null>(null);
  const transcriptionLanguage = languageOverride ?? locale;
  const [sourceMode, setSourceMode] = useState<UploadSourceMode>('file');
  const [file, setFile] = useState<File | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagIds, setTagIds] = useState<number[]>([]);
  // One discriminated stage; the flat fields returned below are derived from it.
  const [state, dispatch] = useReducer(uploadReducer, initialUploadState);
  const [compressionPreset, setPreset] = useState<CompressionPreset>('1080p');
  const fail = useCallback((error: UploadError) => dispatch({ type: 'failed', error }), []);
  const setProgress = useCallback((percent: number) => dispatch({ type: 'progress', percent }), []);
  const compressionAbort = useRef<AbortController | null>(null);
  useEffect(() => () => compressionAbort.current?.abort(), []);
  const uploadInFlight = useRef(false);
  const queryClient = useQueryClient();

  const uploadMutation = useMutation({
    mutationFn: ({ upload, tagIds }: RunUploadMutationVariables) =>
      runUploadWorkflow(upload, tagIds, {
        uploadVideo: (data, onProgress) => apiClient.uploadVideo(data, onProgress),
        createYoutubeVideo: appTrpcClient.videos.createYoutube.mutate,
        addTagsToVideo: appTrpcClient.memberships.addTags.mutate,
      }, setProgress),
    onSuccess: async (warning, { tagIds }) => {
      // Acceptance is distinct from completion of transcription/indexing.
      trackLandingEvent('video_upload_accepted');
      if (warning?.startsWith('youtubeDescription:')) {
        try { await import('@/i18n/youtube-description'); } catch { /* The modal already loads the same guidance. */ }
      }
      dispatch({ type: 'accepted', warning });
      await invalidateAfterVideoUpload(queryClient, { tagsChanged: tagIds.length > 0 });
    },
    onError: (err) => {
      trackLandingEvent('video_upload_failed');
      const apiError = getApiError(err);
      fail(apiError?.code === 'FILE_TOO_LARGE' ? { kind: 'server_file_too_large', params: apiError.params ?? {} }
        : apiError?.code === 'MONTHLY_UPLOAD_LIMIT_EXCEEDED' ? { kind: 'quota', limit: 'monthly' }
        : apiError?.code === 'STORAGE_LIMIT_EXCEEDED' ? { kind: 'quota', limit: 'storage' }
        : apiError?.code === 'YOUTUBE_IMPORT_LIMIT_EXCEEDED' ? { kind: 'quota', limit: 'youtube_imports' }
        : apiError?.code === 'YOUTUBE_IMPORT_PAUSED' ? { kind: 'quota', limit: 'youtube_paused' }
        : { kind: 'unexpected', message: err instanceof Error ? err.message : String(err) });
    },
  });

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (sourceMode !== 'file') {
      return;
    }
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      const validation = prepareVideoUpload({
        source: 'file',
        file: selectedFile,
        title: '',
        description: '',
        maxSizeMb: Infinity,
      });
      if (!validation.isValid) {
        setFile(null);
        setTitle('');
        fail({ kind: 'validation', failure: validation.error, maxSizeMb: validation.maxSizeMb });
        return;
      }

      dispatch({ type: 'edit' });
      setFile(selectedFile);
      // Automatically set filename (without extension) as title
      setTitle(validation.upload.data.title);
    }
  }, [sourceMode, fail]);

  const setCompressionPreset = useCallback((preset: CompressionPreset) => {
    if (uploadInFlight.current) return;
    setPreset(preset);
    dispatch({ type: 'edit' });
  }, []);

  const reset = useCallback(() => {
    setSourceMode('file');
    setLanguageOverride(null);
    setFile(null);
    setYoutubeUrl('');
    setTitle('');
    setDescription('');
    setTagIds([]);
    dispatch({ type: 'reset' });
    setPreset('1080p');
  }, []);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadInFlight.current) return;

    const validation = prepareVideoUpload(sourceMode === 'youtube'
      ? { source: 'youtube', youtubeUrl, title, description }
      : { source: 'file', file, title, description, maxSizeMb: Infinity, transcriptionLanguage: transcriptionLanguage === 'auto' ? undefined : transcriptionLanguage });
    if (!validation.isValid) {
      fail({ kind: 'validation', failure: validation.error, maxSizeMb: validation.maxSizeMb });
      return;
    }

    // Guard before React renders the pending state, including cache refreshes.
    uploadInFlight.current = true;
    let compressed: Awaited<ReturnType<typeof compressVideo>> | undefined;
    let upload = validation.upload;
    try {
      if (upload.source === 'file') {
        const { maxBytes: maxCompressedBytes, blockedBy } = uploadCompressionBudget({
          storageLimitBytes: user?.storage_limit_bytes, storageUsedBytes: user?.used_storage_bytes,
          monthlyLimitBytes: user?.monthly_upload_limit_bytes, monthlyUsedBytes: user?.used_upload_bytes,
          uploadResetsAt: user?.upload_resets_at,
        }, Date.now());
        if (blockedBy) {
          fail({ kind: 'quota', limit: blockedBy === 'storage' ? 'storage' : 'monthly' });
          return;
        }
        const controller = new AbortController();
        compressionAbort.current = controller;
        dispatch({ type: 'compressionStarted' });
        try {
          compressed = await compressVideo(upload.data.file, compressionPreset, {
            signal: controller.signal, onProgress: setProgress, maxBytes: maxCompressedBytes,
          });
          controller.signal.throwIfAborted();
          // The server atomically reserves storage and monthly usage for these actual bytes.
          if (compressedUploadExceedsBudget(compressed.file.size, maxCompressedBytes)) throw new Error('videos.upload.compression.tooLarge');
          dispatch({ type: 'compressionFinished', sizes: { before: upload.data.file.size, after: compressed.file.size } });
          // Build a new upload instead of mutating the validated value.
          upload = { source: 'file', data: { ...upload.data, file: compressed.file } };
        } catch (error) {
          fail(compressionError(error));
          return;
        } finally {
          compressionAbort.current = null;
        }
      }
      dispatch({ type: 'uploadStarted' });
      trackLandingEvent('video_upload_started');
      await uploadMutation.mutateAsync({ upload, tagIds });
    } finally {
      await compressed?.dispose();
      uploadInFlight.current = false;
    }
  }, [sourceMode, youtubeUrl, title, description, file, user, tagIds, uploadMutation, compressionPreset, transcriptionLanguage, fail, setProgress]);

  const message = useMemo(() => (state.phase === 'editing' && state.error ? uploadErrorMessage(state.error) : null), [state]);
  const isCompressing = state.phase === 'compressing';
  const progress = state.phase === 'compressing' || state.phase === 'uploading' ? state.progress : state.phase === 'accepted' ? 100 : 0;

  return {
    transcriptionLanguage,
    setTranscriptionLanguage: setLanguageOverride,
    sourceMode,
    youtubeUrl,
    title,
    description,
    tagIds,
    isUploading: uploadMutation.isPending || isCompressing,
    isCompressing,
    compressionPreset,
    compressionSupported: supportsVideoCompression(),
    compressedSizes: state.phase === 'compressing' ? null : state.compressedSizes,
    setCompressionPreset,
    cancelCompression: () => compressionAbort.current?.abort(),
    progress,
    error: message?.key ?? null,
    errorParams: message?.params ?? {},
    warning: state.phase === 'accepted' ? state.warning : null,
    success: state.phase === 'accepted',
    setTitle,
    setDescription,
    setYoutubeUrl,
    setSourceMode,
    setTagIds,
    handleFileChange,
    handleSubmit,
    reset,
  };
}

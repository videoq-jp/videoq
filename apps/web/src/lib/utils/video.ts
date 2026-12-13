/**
 * Utility functions related to video status
 */

import type { VideoStatus, VideoListItem } from '@videoq/trpc';

/** Subset of ChipLabel colors used for video status */
export type StatusChipColor = 'gray' | 'green' | 'orange' | 'red';

/** Status shown to users: the stored video status plus the visual-preparation states. */
export type DisplayVideoStatus = VideoStatus | 'visual_processing' | 'visual_error';

/** Stored statuses that mean the pipeline is still working on the video. */
export const IN_PROGRESS_STATUSES = ['pending', 'processing', 'indexing', 'uploading'] as const satisfies readonly VideoStatus[];

const IN_PROGRESS_DISPLAY_STATUSES: ReadonlySet<DisplayVideoStatus> = new Set<DisplayVideoStatus>([
  ...IN_PROGRESS_STATUSES,
  'visual_processing',
]);

/** Single source of truth for "is this video still being processed?". */
export function isInProgress(status: DisplayVideoStatus): boolean {
  return IN_PROGRESS_DISPLAY_STATUSES.has(status);
}

// Record<DisplayVideoStatus, …> makes typecheck fail when a status is added without a color/label.
const STATUS_CHIP_COLORS: Record<DisplayVideoStatus, StatusChipColor> = {
  visual_processing: 'orange',
  visual_error: 'red',
  uploading: 'orange',
  pending: 'gray',
  processing: 'orange',
  indexing: 'orange',
  completed: 'green',
  error: 'red',
};

const STATUS_LABEL_KEYS: Record<DisplayVideoStatus, `common.status.${DisplayVideoStatus}`> = {
  visual_processing: 'common.status.visual_processing',
  visual_error: 'common.status.visual_error',
  uploading: 'common.status.uploading',
  pending: 'common.status.pending',
  processing: 'common.status.processing',
  indexing: 'common.status.indexing',
  completed: 'common.status.completed',
  error: 'common.status.error',
};

export function getVideoDisplayStatus(video: Pick<VideoListItem, 'status' | 'visual_processing'>): DisplayVideoStatus {
  if (video.status === 'completed' && video.visual_processing && video.visual_processing.status !== 'ready') {
    return video.visual_processing.status === 'error' ? 'visual_error' : 'visual_processing';
  }
  return video.status;
}

/**
 * Map video status to Digital Agency ChipLabel color
 */
export function getStatusChipColor(status: DisplayVideoStatus): StatusChipColor {
  return STATUS_CHIP_COLORS[status] ?? 'gray';
}

/**
 * Get status label translation key
 */
export function getStatusLabel(status: DisplayVideoStatus): string {
  return STATUS_LABEL_KEYS[status] ?? `common.status.${status}`;
}

/**
 * Format date in locale format
 * @param date ISO date string or Date object
 * @param format 'full' | 'short' - Detail level of datetime format
 * @param locale Optional locale (defaults to browser locale or 'en-US')
 * @returns Formatted date string
 */
export function formatDate(
  date: string | Date,
  format: 'full' | 'short' = 'full',
  locale?: string
): string {
  const dateObj = typeof date === 'string' ? new Date(date) : date;
  const resolvedLocale =
    locale ||
    (typeof navigator !== 'undefined' && navigator.language) ||
    'en-US';

  if (format === 'short') {
    return dateObj.toLocaleDateString(resolvedLocale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  }

  return dateObj.toLocaleString(resolvedLocale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

// Compatibility export for callers of the video utility module.
export { timeStringToSeconds } from '@/lib/video/timestamp';

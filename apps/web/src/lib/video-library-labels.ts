export const LIBRARY_TOOLBAR_LABELS = ["searchPlaceholder", "sortLabel", "sort.uploadedDesc", "sort.uploadedAsc", "sort.titleAsc", "filter.all", "filter.completed", "filter.processing", "filter.error"] as const;
export type LibraryToolbarLabels = Record<typeof LIBRARY_TOOLBAR_LABELS[number], string>;

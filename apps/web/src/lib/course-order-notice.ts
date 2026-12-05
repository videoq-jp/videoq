export type CourseOrderNoticeLabels = { first: string; last: string; saving: string };

/** A visible explanation follows the current order, including optimistic moves. */
export function courseOrderNotice(first: boolean, last: boolean, pending: boolean, labels: CourseOrderNoticeLabels): string | undefined {
  return pending ? labels.saving : first ? labels.first : last ? labels.last : undefined;
}

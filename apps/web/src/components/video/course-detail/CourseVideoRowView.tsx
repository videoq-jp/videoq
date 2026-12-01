import { courseVideoRowClass } from './course-video-row-presentation';
import type { ComponentProps, ReactNode } from 'react';

/** Shared original row layout; callers supply sensor, selection and removal behavior. */
export function CourseVideoRowView({ title, isSelected, isDragging = false, rootProps, dragHandle, status, removal, titleControl }: {
  title: string; isSelected: boolean; isDragging?: boolean; rootProps?: ComponentProps<'div'>;
  dragHandle?: ReactNode; status: ReactNode; removal?: ReactNode; titleControl?: ReactNode;
}) {
  return <div {...rootProps}
    className={courseVideoRowClass(isSelected, isDragging)}>
    {dragHandle}
    {titleControl ?? <CourseVideoTitleView title={title} isSelected={isSelected}>{status}</CourseVideoTitleView>}
    {removal}
  </div>;
}

export function CourseVideoTitleView({ title, isSelected, children }: { title: string; isSelected: boolean; children: ReactNode }) {
  return <button type="button" aria-pressed={isSelected} title={title} className="flex-1 min-w-0 text-left rounded-8 app-focus">
    <span className={`block truncate text-std-17N-170 ${isSelected ? 'font-bold text-key-900' : 'text-solid-gray-800'}`}>{title}</span>
    {children}
  </button>;
}

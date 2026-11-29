import type { ComponentProps, ReactNode } from 'react';

/** Shared original row layout; callers supply sensor, selection and removal behavior. */
export function CourseVideoRowView({ title, isSelected, isDragging = false, rootProps, dragHandle, status, removal, titleControl }: {
  title: string; isSelected: boolean; isDragging?: boolean; rootProps?: ComponentProps<'div'>;
  dragHandle?: ReactNode; status: ReactNode; removal?: ReactNode; titleControl?: ReactNode;
}) {
  return <div {...rootProps}
    className={`group flex cursor-pointer items-center gap-3 rounded-8 px-4 py-3.5 transition-colors ${
      isSelected ? 'border-l-4 border-key-900 bg-blue-50' : 'hover:bg-solid-gray-50'
    } ${isDragging ? 'z-50 border border-solid-gray-420 bg-white' : ''}`}>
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

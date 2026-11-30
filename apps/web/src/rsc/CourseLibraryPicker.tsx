'use client';
import type { ComponentProps } from 'react';
import { CourseDialog, CourseDialogButton, CourseDialogRetry, CourseDialogCancel, useCourseDialog } from './CourseDialog';
export function CourseLibraryPicker(props: Omit<ComponentProps<typeof CourseDialog>, 'kind'>) { return <CourseDialog kind="library" {...props} />; }
export function useCourseLibraryPicker() { const dialog = useCourseDialog('library'); return dialog?.kind === 'library' ? dialog : null; }
export const CourseLibraryPickerButton = CourseDialogButton;
export const CourseLibraryPickerRetry = CourseDialogRetry;
export const CourseLibraryPickerCancel = CourseDialogCancel;

'use client';
import { cloneElement, type ComponentProps, type ReactNode } from 'react';
import { Link, useNavigate, type LinkProps } from 'react-router';
import { useCourseSelection } from './PreparedCourseSelection';
import { useCourseViewer } from './CourseViewer';
import { preparedElement } from './prepared-element';
export function SharedCourseVideoRows({ rows }: { rows: readonly { id: number; active: ReactNode; inactive: ReactNode }[] }) {
  const selection = useCourseSelection(), viewer = useCourseViewer();
  return rows.map(row => cloneElement(preparedElement<ComponentProps<'button'>>(row.id === selection.selectedId ? row.active : row.inactive), {
    key: row.id, disabled: !selection.enabled, onClick: () => { if (selection.enabled) { selection.select(row.id); viewer.revealPlayer(); } },
  }));
}
export function SharedCourseHomeButton({ to, template }: { to: string; template: ReactNode }) {
  const navigate = useNavigate(); return cloneElement(preparedElement<ComponentProps<'button'>>(template), { onClick: () => { void navigate(to); } });
}

export function SharedCourseLink(props: LinkProps) { return <Link {...props} discover="none" prefetch="none" />; }

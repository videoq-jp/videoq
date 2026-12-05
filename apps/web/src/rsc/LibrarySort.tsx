'use client';
import { cloneElement, useLayoutEffect, useRef, type ReactElement, type ComponentProps } from 'react';
import { useLibraryUpdate } from './LibraryControls';
import { LIBRARY_ORDERINGS, type LibraryOrdering } from '../lib/video-library-parameters';
import { preparedElement } from './prepared-element';

/** Keep the server-rendered native control and enhance only its URL update. */
export function LibrarySort({ value, children }: {
  value: LibraryOrdering; children: ReactElement<ComponentProps<'select'>>;
}) {
  const update = useLibraryUpdate();
  const root = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { const select = root.current?.querySelector('select'); if (select) select.value = value; }, [value]);
  return <span ref={root} className="contents">{cloneElement(preparedElement<ComponentProps<'select'>>(children), { defaultValue: value, onChange: event => {
    const ordering = LIBRARY_ORDERINGS.find(item => item === event.currentTarget.value);
    if (ordering) update({ ordering: ordering === 'uploaded_at_desc' ? null : ordering });
  } })}</span>;
}

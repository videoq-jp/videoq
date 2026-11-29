'use client';
import { cloneElement, useRef, useState, type ReactElement, type ComponentProps } from 'react';
import { useLibraryUpdate } from './LibraryControls';
import type { VideoLibrarySort, LibrarySortLabels } from '../components/video/VideoLibrarySort';
import type { LibraryOrdering } from '../lib/video-library-parameters';

/** Keep the existing Radix control, loading its keyboard/listbox code when approached. */
export function LibrarySort({ value, labels, failureLabel, children }: {
  value: LibraryOrdering; children: ReactElement<ComponentProps<'button'>>; labels: LibrarySortLabels; failureLabel: string;
}) {
  const update = useLibraryUpdate();
  const onChange = (ordering: LibraryOrdering) => update({ ordering: ordering === 'uploaded_at_desc' ? null : ordering });
  const [loaded, setLoaded] = useState<{ Component: typeof VideoLibrarySort; open: boolean; focus: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const loading = useRef(false), open = useRef(false), trigger = useRef<HTMLButtonElement>(null);
  const load = () => {
    if (loading.current) return;
    loading.current = true; setFailed(false);
    void import('../components/video/VideoLibrarySort').then(module => {
      setLoaded({ Component: module.VideoLibrarySort, open: open.current, focus: document.activeElement === trigger.current });
    }).catch(() => { loading.current = false; setFailed(true); });
  };
  if (loaded) return <loaded.Component value={value} onChange={onChange} labels={labels} defaultOpen={loaded.open} restoreFocus={loaded.focus} />;
  return <>
    {cloneElement(children, { ref: trigger,
      onPointerEnter: load, onFocus: load, onClick: () => { open.current = true; load(); },
      onKeyDown: event => { if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); open.current = true; load(); } },
    })}
    {failed && <span role="alert">{failureLabel}</span>}
  </>;
}

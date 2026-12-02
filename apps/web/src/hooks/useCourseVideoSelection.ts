import { useCallback, useState } from 'react';

type Selection = { owner: { scope: string }; requested: number | null; automatic: number | null };

/** The caller scopes IDs to a verified document owner and course. No video records are needed. */
export function useCourseVideoSelection(scope: string, videoIds: readonly number[]) {
  const first = videoIds[0] ?? null;
  const [selection, setSelection] = useState<Selection>(() => ({ owner: { scope }, requested: null, automatic: first }));
  const present = new Set(videoIds);
  const current = selection.owner.scope === scope ? selection : { owner: { scope }, requested: null, automatic: first };
  if (selection.owner.scope !== scope) setSelection(current);
  else if (first !== null && (selection.automatic === null || !present.has(selection.automatic))) setSelection({ ...selection, automatic: first });
  const selectedVideoId = current.requested !== null && present.has(current.requested) ? current.requested
    : current.automatic !== null && present.has(current.automatic) ? current.automatic : first;
  const owner = current.owner;
  const selectVideo = useCallback((id: number) => {
    setSelection(current => current.owner === owner ? { ...current, requested: id } : current);
  }, [owner]);
  const clearVideo = useCallback((id: number) => {
    // A completed removal cannot undo a newer manual selection or another screen.
    setSelection(current => current.owner === owner && current.requested === id ? { ...current, requested: null } : current);
  }, [owner]);
  return { selectedVideoId, selectVideo, clearVideo, lifetime: owner };
}

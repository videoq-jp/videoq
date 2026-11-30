export type CourseOperationKind = 'dashboard' | 'participants' | 'library' | 'edit' | 'share' | 'remove' | 'reorder' | 'delete' | 'leave';
/** One synchronous lease per mounted course; old releases never unlock a newer operation. */
export function courseOperationLock() {
  let active = false;
  let current: { kind: CourseOperationKind } | null = null;
  const listeners = new Set<() => void>();
  const changed = () => { for (const listener of listeners) listener(); };
  return {
    start() { active = true; },
    stop() { active = false; current = null; changed(); },
    snapshot: () => current?.kind ?? null,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    acquire(kind: CourseOperationKind) {
      if (!active || current) return null;
      const lease = { kind }; current = lease; changed();
      return () => { if (current === lease) { current = null; changed(); } };
    },
  };
}
export type CourseOperationLock = ReturnType<typeof courseOperationLock>;

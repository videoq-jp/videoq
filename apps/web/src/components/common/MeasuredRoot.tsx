import { useLayoutEffect, type ReactNode } from 'react'

/** Measures only the initial React root commit, not lazy route/data readiness. */
export function MeasuredRoot({ children, mode }: { children: ReactNode; mode: 'hydrate' | 'mount' }) {
  useLayoutEffect(() => {
    const end = `videoq:root:${mode}:commit`
    performance.mark(end)
    performance.measure(`videoq:root:${mode}`, `videoq:root:${mode}:begin`, end)
  }, [mode])
  return children
}

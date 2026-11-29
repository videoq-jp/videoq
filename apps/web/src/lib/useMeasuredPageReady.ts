import { useEffect } from 'react';

/** Local lab readiness after the actual page commits, including lazy hydration. */
export function useMeasuredPageReady(page: string, ready = true) {
  useEffect(() => {
    if (ready && new URLSearchParams(location.search).get('measurement') === 'test') {
      performance.mark(`videoq:page:${page}:ready`);
    }
  }, [page, ready]);
}

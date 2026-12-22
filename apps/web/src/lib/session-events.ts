/** Browser notifications for session changes initiated by API operations. */
export const SESSION_CHANGING_EVENT = 'videoq:session-changing';
export const SESSION_CHECK_EVENT = 'videoq:session-check';

export function notifySession(event: typeof SESSION_CHANGING_EVENT | typeof SESSION_CHECK_EVENT) {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(event));
}

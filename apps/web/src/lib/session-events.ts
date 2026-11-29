/** Small shared protocol for the RSC root and transitional auth operations. */
export const SESSION_CHANGING_EVENT = 'videoq:session-changing';
export const SESSION_CHECK_EVENT = 'videoq:session-check';

export function notifySession(event: typeof SESSION_CHANGING_EVENT | typeof SESSION_CHECK_EVENT) {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(event));
}

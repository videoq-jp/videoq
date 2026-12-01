export function storageOrigins(value = '') {
  return value.split(/\s+/).filter(Boolean).map((origin) => {
    if (!/^https?:\/\/([a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?|\[[a-fA-F0-9:]+\])(:[0-9]{1,5})?$/.test(origin)) {
      throw new Error('VIDEOQ_CSP_STORAGE_ORIGINS must contain only HTTP(S) origins');
    }
    return new URL(origin).origin;
  });
}

export function extendStoragePolicy(policy, origins) {
  return policy.split(';').map((part) => {
    const directive = part.trim();
    return /^(connect|media|img)-src\b/.test(directive) && origins.length
      ? `${directive} ${origins.join(' ')}` : directive;
  }).join('; ');
}
export function hasSessionCookie(cookie) {
  return /(?:^|;)\s*(?:__Secure-)?better-auth[.-]session_token=/.test(cookie ?? '');
}

/** Public document URLs whose masthead may depend on a presented session. */
export function isPersonalizablePublicDocument(pathname) {
  return /^\/(?:en\/)?(?:guides(?:\/[a-z0-9-]+)?|terms|privacy|refund|legal)(?:\.html)?\/?$/.test(pathname);
}

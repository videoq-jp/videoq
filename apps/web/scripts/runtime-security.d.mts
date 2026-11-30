export function hasSessionCookie(cookie: string | null): boolean;
export function storageOrigins(value?: string): string[];
export function extendStoragePolicy(policy: string, origins: string[]): string;
export function isPersonalizablePublicDocument(pathname: string): boolean;

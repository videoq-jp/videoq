/** All list controls preserve unrelated conditions and reset pagination. */
export function updateLibrarySearch(current: URLSearchParams, updates: Record<string, string | null>) {
  const next = new URLSearchParams(current);
  next.delete('page');
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === '') next.delete(key); else next.set(key, value);
  }
  return next;
}

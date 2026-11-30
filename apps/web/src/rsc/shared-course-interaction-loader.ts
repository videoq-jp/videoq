export function loadSharedCourseInteraction() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./SharedCourseInteraction'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Shared interaction loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

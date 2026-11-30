export function loadCourseShare() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./CourseShareIsland'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course sharing loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

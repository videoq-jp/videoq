export function loadCourseExit() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./course-exit-mutation'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course update loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

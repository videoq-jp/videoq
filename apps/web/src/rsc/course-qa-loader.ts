export function loadCourseQa() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./CourseQaIsland'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course QA loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

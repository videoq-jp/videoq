export function loadCourseEditor() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./CourseEditorIsland'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course editor loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

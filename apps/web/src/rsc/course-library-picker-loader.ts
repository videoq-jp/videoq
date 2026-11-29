export function loadCourseLibraryPicker() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./CourseLibraryPickerIsland'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course library picker loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

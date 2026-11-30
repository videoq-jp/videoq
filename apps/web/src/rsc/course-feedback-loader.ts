export function loadCourseFeedback() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./CourseFeedbackIsland'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course feedback loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

export function loadCourseVideoMutation() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./course-video-mutation'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course video update loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

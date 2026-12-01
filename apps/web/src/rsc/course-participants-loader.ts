export function loadCourseParticipants() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./CourseParticipantsIsland'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course participants loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

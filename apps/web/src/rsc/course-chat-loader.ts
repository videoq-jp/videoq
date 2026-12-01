export function loadCourseChat() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./CourseChatIsland'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course chat loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

export function loadCourseDashboard() {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    import('./CourseDashboardIsland'),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course dashboard loading timed out')), 15000); }),
  ]).finally(() => clearTimeout(timer));
}

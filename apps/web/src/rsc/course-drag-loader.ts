export const loadCourseDragEngine = () => import('./CourseDragEngine');
export type LoadedCourseDragEngine = Awaited<ReturnType<typeof loadCourseDragEngine>>;

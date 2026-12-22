import type { ReactNode } from 'react';

/** Original overview/QA structure. Panels supply their state and content. */
export function CourseLearningDetailsView({ tabs, overviewPanel, qaPanel }: {
  tabs: ReactNode; overviewPanel: ReactNode; qaPanel: ReactNode;
}) {
  return <div>{tabs}{overviewPanel}{qaPanel}</div>;
}

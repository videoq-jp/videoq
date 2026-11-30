import type { ComponentProps, ReactNode } from 'react';

// Same SVG nodes/defaults as the existing lucide-react course icons, without a client context.
function CourseIcon({ name, children, className, ...props }: ComponentProps<'svg'> & { name: string; children: ReactNode }) {
  return <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    className={`lucide lucide-${name}${className ? ` ${className}` : ''}`} aria-hidden={props['aria-label'] || props['aria-labelledby'] ? undefined : true} {...props}>{children}</svg>;
}
export function ArrowUp(props: ComponentProps<'svg'>) { return <CourseIcon name="arrow-up" {...props}><path d="m5 12 7-7 7 7" /><path d="M12 19V5" /></CourseIcon>; }
export function ArrowDown(props: ComponentProps<'svg'>) { return <CourseIcon name="arrow-down" {...props}><path d="M12 5v14" /><path d="m19 12-7 7-7-7" /></CourseIcon>; }
export function ArrowRight(props: ComponentProps<'svg'>) { return <CourseIcon name="arrow-right" {...props}><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></CourseIcon>; }
export function GripVertical(props: ComponentProps<'svg'>) { return <CourseIcon name="grip-vertical" {...props}><circle cx="9" cy="12" r="1" /><circle cx="9" cy="5" r="1" /><circle cx="9" cy="19" r="1" /><circle cx="15" cy="12" r="1" /><circle cx="15" cy="5" r="1" /><circle cx="15" cy="19" r="1" /></CourseIcon>; }
export function Plus(props: ComponentProps<'svg'>) { return <CourseIcon name="plus" {...props}><path d="M5 12h14" /><path d="M12 5v14" /></CourseIcon>; }

export function Trash2(props: ComponentProps<'svg'>) { return <CourseIcon name="trash lucide-trash-2" {...props}><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></CourseIcon>; }

export function Pencil(props: ComponentProps<'svg'>) { return <CourseIcon name="pencil" {...props}><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" /><path d="m15 5 4 4" /></CourseIcon>; }

export function LogOut(props: ComponentProps<'svg'>) { return <CourseIcon name="log-out" {...props}><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /></CourseIcon>; }

export function Share2(props: ComponentProps<'svg'>) { return <CourseIcon name="share-2" {...props}><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" x2="15.42" y1="13.51" y2="17.49" /><line x1="15.41" x2="8.59" y1="6.51" y2="10.49" /></CourseIcon>; }

export function Users(props: ComponentProps<'svg'>) { return <CourseIcon name="users" {...props}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><path d="M16 3.128a4 4 0 0 1 0 7.744" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="9" cy="7" r="4" /></CourseIcon>; }

export function BarChart3(props: ComponentProps<'svg'>) { return <CourseIcon name="chart-column lucide-bar-chart-3" {...props}><path d="M3 3v16a2 2 0 0 0 2 2h16" /><path d="M18 17V9" /><path d="M13 17V5" /><path d="M8 17v-3" /></CourseIcon>; }

export function MoreHorizontal(props: ComponentProps<'svg'>) { return <CourseIcon name="ellipsis lucide-more-horizontal" {...props}><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" /></CourseIcon>; }

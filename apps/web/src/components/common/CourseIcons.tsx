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
export function ArrowLeft(props: ComponentProps<'svg'>) { return <CourseIcon name="arrow-left" {...props}><path d="m12 19-7-7 7-7" /><path d="M19 12H5" /></CourseIcon>; }
export function ChevronDown(props: ComponentProps<'svg'>) { return <CourseIcon name="chevron-down" {...props}><path d="m6 9 6 6 6-6" /></CourseIcon>; }
export function ChevronUp(props: ComponentProps<'svg'>) { return <CourseIcon name="chevron-up" {...props}><path d="m18 15-6-6-6 6" /></CourseIcon>; }
export function BookOpen(props: ComponentProps<'svg'>) { return <CourseIcon name="book-open" {...props}><path d="M12 5v16" /><path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z" /></CourseIcon>; }
export function Send(props: ComponentProps<'svg'>) { return <CourseIcon name="send" {...props}><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></CourseIcon>; }
// Immutable SVG geometry can be referenced across prepared active/inactive tabs.
const alignLeftPaths = [<path key="0" d="M21 5H3"></path>, <path key="1" d="M15 12H3"></path>, <path key="2" d="M17 19H3"></path>];
export function AlignLeft(props: ComponentProps<'svg'>) { return <CourseIcon name="text-align-start lucide-text lucide-align-left" {...props}>{alignLeftPaths}</CourseIcon>; }
const listPaths = [<path key="0" d="M3 5h.01"></path>, <path key="1" d="M3 12h.01"></path>, <path key="2" d="M3 19h.01"></path>, <path key="3" d="M8 5h13"></path>, <path key="4" d="M8 12h13"></path>, <path key="5" d="M8 19h13"></path>];
export function List(props: ComponentProps<'svg'>) { return <CourseIcon name="list" {...props}>{listPaths}</CourseIcon>; }
const sparklesPaths = [<path key="0" d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"></path>, <path key="1" d="M20 2v4"></path>, <path key="2" d="M22 4h-4"></path>, <circle key="3" cx="4" cy="20" r="2"></circle>];
export function Sparkles(props: ComponentProps<'svg'>) { return <CourseIcon name="sparkles lucide-stars" {...props}>{sparklesPaths}</CourseIcon>; }
const messageCirclePaths = [<path key="0" d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"></path>];
export function MessageCircle(props: ComponentProps<'svg'>) { return <CourseIcon name="message-circle" {...props}>{messageCirclePaths}</CourseIcon>; }

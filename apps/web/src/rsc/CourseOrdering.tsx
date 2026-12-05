'use client';
import { useCourseMoveFocus } from '../hooks/useCourseMoveFocus';
import { Children, cloneElement, createContext, useContext, useId, useCallback, useState, useLayoutEffect, useEffect, type ComponentProps, type JSX, type ReactElement, type ReactNode } from 'react';
import { useNavigate, useRevalidator } from 'react-router';
import { deferredCourseDrag, type DeferredCourseDragState } from './deferred-course-drag';
import { COURSE_DRAG_INSTRUCTIONS } from './course-drag-instructions';
import { courseDragRegistry, type CourseDragBinding, type CourseDragRegistry } from './course-drag-contract';
import { preparedElement } from './prepared-element';
import { useCourseOrder } from './useCourseOrder';
import { courseOrderNotice, type CourseOrderNoticeLabels } from '../lib/course-order-notice';
export type PreparedCourseRow = { id: number; content: JSX.Element };
type Order = ReturnType<typeof useCourseOrder> & { registry: CourseDragRegistry; contextId: string; bindings: ReadonlyMap<number, CourseDragBinding>; deferred: ReturnType<typeof deferredCourseDrag>; loading: boolean };
const OrderContext = createContext<Order | null>(null);
const RowContext = createContext<{ id: number; noticeId: string } | null>(null);
function useOrder() { const order = useContext(OrderContext); if (!order) throw new Error('Missing course ordering'); return order; }
function useRow() { const row = useContext(RowContext); if (!row) throw new Error('Missing sortable course row'); return row; }

/** Server-prepared owned rows. The caller keys this controller by verified owner. */
export function CourseOrdering({ rows, locale, list, failure, retry }: {
  rows: PreparedCourseRow[]; locale: 'ja' | 'en'; list: ReactElement<ComponentProps<'ul'>>; failure: ReactNode; retry?: ReactElement<ComponentProps<'button'>>;
}) {
  const { revalidate } = useRevalidator();
  const dragId = useId();
  const order = useCourseOrder(rows.map(row => row.id), locale, revalidate);
  const [registry] = useState(courseDragRegistry);
  const [drag, setDrag] = useState<DeferredCourseDragState>({ engine: null, loading: false, failed: false, revision: 0 });
  const [deferred] = useState(() => deferredCourseDrag(setDrag));
  useLayoutEffect(() => { deferred.start(); return () => deferred.stop(); }, [deferred]);
  const [bindings, setBindings] = useState<ReadonlyMap<number, CourseDragBinding>>(() => new Map());
  const onBinding = useCallback((id: number, binding: CourseDragBinding | null) => {
    setBindings(current => {
      const previous = current.get(id);
      if (!binding && !previous) return current;
      if (binding && previous && previous.attributes === binding.attributes && previous.listeners.onPointerDown === binding.listeners.onPointerDown && previous.listeners.onKeyDown === binding.listeners.onKeyDown && previous.dragging === binding.dragging && previous.style.transform === binding.style.transform && previous.style.transition === binding.style.transition) return current;
      const next = new Map(current); if (binding) next.set(id, binding); else next.delete(id); return next;
    });
  }, []);
  useEffect(() => { if (!drag.engine || !deferred.hasInput()) return; const timer = setTimeout(() => deferred.handoff(bindings, registry, dragId), 0); return () => clearTimeout(timer); }, [deferred, bindings, registry, dragId, drag]);
  const moveVisible = (id: number, target: number) => {
    const row = registry.row(id);
    return row && !row.closest('[hidden]') ? order.move(id, target) : Promise.resolve();
  };
  const byId = new Map(rows.map(row => [row.id, row.content]));
  return <OrderContext value={{ ...order, move: moveVisible, registry, contextId: dragId, bindings, deferred, loading: drag.loading }}>
    {(order.failed || drag.failed) && <div className="mb-6">{failure}{drag.failed && retry && <ReloadControl>{retry}</ReloadControl>}</div>}
    {cloneElement(preparedElement<ComponentProps<'ul'>>(list), { children: order.ids.map(id => <SortableRow key={id} id={id}>{byId.get(id)!}</SortableRow>) })}
    <div id={dragId} style={{ display: 'none' }}>{COURSE_DRAG_INSTRUCTIONS}</div>
    {drag.engine && <drag.engine.CourseDragEngine ids={order.ids} disabled={order.pending} contextId={dragId} registry={registry} onBinding={onBinding} onMove={moveVisible} />}
  </OrderContext>;
}
function SortableRow({ id, children }: { id: number; children: ReactElement<ComponentProps<'li'>> }) {
  const noticeId = useId();
  const element = preparedElement<ComponentProps<'li'>>(children);
  const order = useOrder();
  const attach = useCallback((node: HTMLLIElement | null) => order.registry.attachRow(id, node), [order.registry, id]);
  const binding = order.bindings.get(id);
  return <RowContext value={{ id, noticeId }}>{cloneElement(element, {
    ref: attach,
    style: { ...element.props.style, ...(binding?.style ?? { opacity: 1 }) },
    className: `${element.props.className ?? ''}${binding?.dragging ? ' z-50 bg-white' : ''}`,
  })}</RowContext>;
}

export function CourseDragHandle({ children }: { children: ReactElement<ComponentProps<'button'>> }) {
  const order = useOrder(), { id, noticeId } = useRow();
  const attach = useCallback((node: HTMLButtonElement | null) => order.registry.attachHandle(id, node), [order.registry, id]);
  const binding = order.bindings.get(id);
  if (order.ids.length < 2) return null;
  return cloneElement(preparedElement<ComponentProps<'button'>>(children), { ref: attach, role: 'button', tabIndex: 0, 'aria-roledescription': 'sortable', ...binding?.attributes, 'aria-describedby': order.contextId + (order.pending ? ` ${noticeId}` : ''),
    'aria-disabled': order.pending, 'aria-busy': order.loading, onClick: event => event.stopPropagation(),
    onFocus: () => order.deferred.warmup(), onPointerEnter: () => order.deferred.warmup(),
    onPointerDown: event => {
      if (order.pending) return;
      if (binding?.listeners.onPointerDown) binding.listeners.onPointerDown(event);
      else order.deferred.pointer(id, event.currentTarget, event.nativeEvent);
    },
    onKeyDown: event => {
      if (order.pending) return;
      if (binding?.listeners.onKeyDown) binding.listeners.onKeyDown(event);
      else order.deferred.keyboard(id, event.currentTarget, event.nativeEvent);
    },
  });
}
export function CourseMoveButton({ direction, label, children }: { direction: 'up' | 'down'; label?: string; children: ReactElement<ComponentProps<'button'>> }) {
  const order = useOrder(), { id, noticeId } = useRow();
  const rememberFocus = useCourseMoveFocus();
  if (order.ids.length < 2) return null;
  const index = order.ids.indexOf(id), target = index + (direction === 'up' ? -1 : 1);
  const blocked = order.pending || target < 0 || target >= order.ids.length;
  return cloneElement(preparedElement<ComponentProps<'button'>>(children), { ...(label ? { 'aria-label': label } : {}), 'aria-disabled': blocked, 'aria-describedby': blocked ? noticeId : undefined, onClick: event => {
    event.stopPropagation();
    if (order.pending || target < 0 || target >= order.ids.length) { event.preventDefault(); return; }
    rememberFocus(event.currentTarget); const targetId = order.ids[target];
    if (targetId !== undefined) void order.move(id, targetId);
  } });
}
export function CourseOrderNotice({ labels, children }: { labels: CourseOrderNoticeLabels; children: ReactElement<ComponentProps<'p'>> }) {
  const order = useOrder(), { id, noticeId } = useRow();
  if (order.ids.length < 2) return null;
  const index = order.ids.indexOf(id);
  const message = courseOrderNotice(index === 0, index === order.ids.length - 1, order.pending, labels);
  return cloneElement(preparedElement<ComponentProps<'p'>>(children), { id: noticeId, hidden: !message, children: message });
}
export function CourseOpenButton({ to, label, children }: { to: string; label?: string; children: ReactElement<ComponentProps<'button'>> }) {
  const navigate = useNavigate();
  return cloneElement(preparedElement<ComponentProps<'button'>>(children), { ...(label ? { 'aria-label': label } : {}), onClick: () => { void navigate(to); } });
}

function ReloadControl({ children }: { children: ReactElement<ComponentProps<'button'>> }) {
  return cloneElement(preparedElement<ComponentProps<'button'>>(children), { onClick: () => location.reload() });
}

/** Fill a shared server-prepared title template without shipping its style factory. */
export function CourseTitleButton({ to, name, description, children }: { to: string; name: string; description: string; children: ReactElement<ComponentProps<'button'>> }) {
  const navigate = useNavigate();
  const template = preparedElement<ComponentProps<'button'>>(children);
  const slots = Children.toArray(template.props.children);
  if (slots.length !== 2) throw new Error('Expected course title and description slots');
  return cloneElement(template, { onClick: () => { void navigate(to); }, children: [
    cloneElement(preparedElement<ComponentProps<'span'>>(slots[0]), { children: name }),
    cloneElement(preparedElement<ComponentProps<'span'>>(slots[1]), { children: description }),
  ] });
}

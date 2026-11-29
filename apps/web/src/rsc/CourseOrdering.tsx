'use client';
import { cloneElement, createContext, useContext, useId, useCallback, useState, type ComponentProps, type JSX, type ReactElement, type ReactNode } from 'react';
import { useNavigate, useRevalidator } from 'react-router';
import { CourseDragEngine } from './CourseDragEngine';
import { courseDragRegistry, type CourseDragBinding, type CourseDragRegistry } from './course-drag-contract';
import { preparedElement } from './prepared-element';
import { useCourseOrder } from './useCourseOrder';
export type PreparedCourseRow = { id: number; content: JSX.Element };
type Order = ReturnType<typeof useCourseOrder> & { registry: CourseDragRegistry; contextId: string; bindings: ReadonlyMap<number, CourseDragBinding> };
const OrderContext = createContext<Order | null>(null);
const RowContext = createContext<{ id: number } | null>(null);
function useOrder() { const order = useContext(OrderContext); if (!order) throw new Error('Missing course ordering'); return order; }
function useRow() { const row = useContext(RowContext); if (!row) throw new Error('Missing sortable course row'); return row; }

/** Server-prepared owned rows. The caller keys this controller by verified owner. */
export function CourseOrdering({ rows, locale, list, failure }: {
  rows: PreparedCourseRow[]; locale: 'ja' | 'en'; list: ReactElement<ComponentProps<'ul'>>; failure: ReactNode;
}) {
  const { revalidate } = useRevalidator();
  const dragId = useId();
  const order = useCourseOrder(rows.map(row => row.id), locale, revalidate);
  const [registry] = useState(courseDragRegistry);
  const [bindings, setBindings] = useState<ReadonlyMap<number, CourseDragBinding>>(() => new Map());
  const onBinding = useCallback((id: number, binding: CourseDragBinding | null) => {
    setBindings(current => {
      const previous = current.get(id);
      if (!binding && !previous) return current;
      if (binding && previous && previous.attributes === binding.attributes && previous.listeners.onPointerDown === binding.listeners.onPointerDown && previous.listeners.onKeyDown === binding.listeners.onKeyDown && previous.dragging === binding.dragging && previous.style.transform === binding.style.transform && previous.style.transition === binding.style.transition) return current;
      const next = new Map(current); if (binding) next.set(id, binding); else next.delete(id); return next;
    });
  }, []);
  const byId = new Map(rows.map(row => [row.id, row.content]));
  return <OrderContext value={{ ...order, registry, contextId: dragId, bindings }}>
    {order.failed && <div className="mb-6">{failure}</div>}
    {cloneElement(preparedElement<ComponentProps<'ul'>>(list), { children: order.ids.map(id => <SortableRow key={id} id={id}>{byId.get(id)!}</SortableRow>) })}
    <CourseDragEngine ids={order.ids} disabled={order.pending} contextId={dragId} registry={registry} onBinding={onBinding} onMove={order.move} />
  </OrderContext>;
}
function SortableRow({ id, children }: { id: number; children: ReactElement<ComponentProps<'li'>> }) {
  const element = preparedElement<ComponentProps<'li'>>(children);
  const order = useOrder();
  const attach = useCallback((node: HTMLLIElement | null) => order.registry.attachRow(id, node), [order.registry, id]);
  const binding = order.bindings.get(id);
  return <RowContext value={{ id }}>{cloneElement(element, {
    ref: attach,
    style: { ...element.props.style, ...(binding?.style ?? { opacity: 1 }) },
    className: `${element.props.className ?? ''}${binding?.dragging ? ' z-50 bg-white' : ''}`,
  })}</RowContext>;
}

export function CourseDragHandle({ children }: { children: ReactElement<ComponentProps<'button'>> }) {
  const order = useOrder(), { id } = useRow();
  const attach = useCallback((node: HTMLButtonElement | null) => order.registry.attachHandle(id, node), [order.registry, id]);
  const binding = order.bindings.get(id);
  if (order.ids.length < 2) return null;
  return cloneElement(preparedElement<ComponentProps<'button'>>(children), { ref: attach, role: 'button', tabIndex: 0, 'aria-roledescription': 'sortable', 'aria-describedby': order.contextId, ...binding?.attributes, ...binding?.listeners,
    'aria-disabled': order.pending, onClick: event => event.stopPropagation(),
  });
}
export function CourseMoveButton({ direction, label, children }: { direction: 'up' | 'down'; label?: string; children: ReactElement<ComponentProps<'button'>> }) {
  const order = useOrder(), { id } = useRow();
  if (order.ids.length < 2) return null;
  const index = order.ids.indexOf(id), target = index + (direction === 'up' ? -1 : 1);
  return cloneElement(preparedElement<ComponentProps<'button'>>(children), { ...(label ? { 'aria-label': label } : {}), disabled: order.pending || target < 0 || target >= order.ids.length, onClick: event => {
    event.stopPropagation(); const targetId = order.ids[target];
    if (targetId !== undefined) void order.move(id, targetId);
  } });
}
export function CourseOpenButton({ to, label, children }: { to: string; label?: string; children: ReactElement<ComponentProps<'button'>> }) {
  const navigate = useNavigate();
  return cloneElement(preparedElement<ComponentProps<'button'>>(children), { ...(label ? { 'aria-label': label } : {}), onClick: () => { void navigate(to); } });
}

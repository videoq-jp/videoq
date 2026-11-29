'use client';
import { cloneElement, createContext, useContext, useId, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { useNavigate, useRevalidator } from 'react-router';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useCourseOrder } from './useCourseOrder';
export type PreparedCourseRow = { id: number; content: ReactElement<ComponentProps<'li'>> };
type Order = ReturnType<typeof useCourseOrder>;
const OrderContext = createContext<Order | null>(null);
const RowContext = createContext<{ id: number; sortable: ReturnType<typeof useSortable> } | null>(null);
function useOrder() { const order = useContext(OrderContext); if (!order) throw new Error('Missing course ordering'); return order; }
function useRow() { const row = useContext(RowContext); if (!row) throw new Error('Missing sortable course row'); return row; }

/** Server-prepared owned rows. The caller keys this controller by verified owner. */
export function CourseOrdering({ rows, locale, list, failure }: {
  rows: PreparedCourseRow[]; locale: 'ja' | 'en'; list: ReactElement<ComponentProps<'ul'>>; failure: ReactNode;
}) {
  const { revalidate } = useRevalidator();
  const dragId = useId();
  const order = useCourseOrder(rows.map(row => row.id), locale, revalidate);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const byId = new Map(rows.map(row => [row.id, row.content]));
  return <OrderContext value={order}>
    {order.failed && <div className="mb-6">{failure}</div>}
    <DndContext id={dragId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
      if (over) void order.move(Number(active.id), Number(over.id));
    }}>
      <SortableContext items={order.ids} strategy={verticalListSortingStrategy}>
        {cloneElement(list, { children: order.ids.map(id => <SortableRow key={id} id={id}>{byId.get(id)!}</SortableRow>) })}
      </SortableContext>
    </DndContext>
  </OrderContext>;
}
function SortableRow({ id, children }: { id: number; children: ReactElement<ComponentProps<'li'>> }) {
  const order = useOrder();
  const sortable = useSortable({ id, disabled: order.pending || order.ids.length < 2 });
  return <RowContext value={{ id, sortable }}>{cloneElement(children, {
    ref: sortable.setNodeRef,
    style: { ...children.props.style, transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition, opacity: sortable.isDragging ? 0.5 : 1 },
    className: `${children.props.className ?? ''}${sortable.isDragging ? ' z-50 bg-white' : ''}`,
  })}</RowContext>;
}
export function CourseDragHandle({ children }: { children: ReactElement<ComponentProps<'button'>> }) {
  const order = useOrder(), { sortable } = useRow();
  if (order.ids.length < 2) return null;
  return cloneElement(children, { ref: sortable.setActivatorNodeRef, ...sortable.attributes, ...sortable.listeners,
    'aria-disabled': order.pending, onClick: event => event.stopPropagation(),
  });
}
export function CourseMoveButton({ direction, children }: { direction: 'up' | 'down'; children: ReactElement<ComponentProps<'button'>> }) {
  const order = useOrder(), { id } = useRow();
  if (order.ids.length < 2) return null;
  const index = order.ids.indexOf(id), target = index + (direction === 'up' ? -1 : 1);
  return cloneElement(children, { disabled: order.pending || target < 0 || target >= order.ids.length, onClick: event => {
    event.stopPropagation(); const targetId = order.ids[target];
    if (targetId !== undefined) void order.move(id, targetId);
  } });
}
export function CourseOpenButton({ to, children }: { to: string; children: ReactElement<ComponentProps<'button'>> }) {
  const navigate = useNavigate();
  return cloneElement(children, { onClick: () => { void navigate(to); } });
}

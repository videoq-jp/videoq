'use client';
import { useLayoutEffect, useMemo } from 'react';
import { DndContext, KeyboardSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CoursePointerSensor } from './course-pointer-replay';
import { courseKeyboardCancelCode } from './course-keyboard-replay';
import { COURSE_POINTER_ACTIVATION_DISTANCE, type CourseDragBinding, type CourseDragRegistry } from './course-drag-contract';

/** Sensors register the existing row/handle DOM; mounting this engine never replaces a row. */
export function CourseDragEngine({ ids, disabled, contextId, registry, onBinding, onMove, advancePointer }: {
  ids: number[]; disabled: boolean; contextId: string; registry: CourseDragRegistry;
  onBinding: (id: number, binding: CourseDragBinding | null) => void; onMove: (id: number, target: number) => Promise<void>; advancePointer?: (signal: AbortSignal) => Promise<void>;
}) {
  const pointerOptions = useMemo(() => ({ activationConstraint: { distance: COURSE_POINTER_ACTIVATION_DISTANCE }, registry, advance: advancePointer }), [registry, advancePointer]);
  const keyboardOptions = useMemo(() => ({ coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: {
    start: ['Space', 'Enter'], end: ['Space', 'Enter'], cancel: ['Escape', courseKeyboardCancelCode(contextId)],
  } }), [contextId]);
  useLayoutEffect(() => {
    const doc = registry.document();
    return () => {
      const view = doc?.defaultView;
      if (view) {
        doc.dispatchEvent(new view.KeyboardEvent('keydown', { code: courseKeyboardCancelCode(contextId), cancelable: true }));
        doc.dispatchEvent(new view.Event('pointercancel'));
      }
    };
  }, [registry, contextId]);
  const sensors = useSensors(useSensor(CoursePointerSensor, pointerOptions), useSensor(KeyboardSensor, keyboardOptions));
  return <DndContext id={contextId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
    if (over) void onMove(Number(active.id), Number(over.id));
  }}><SortableContext items={ids} strategy={verticalListSortingStrategy}>
    {ids.map(id => <SensorRow key={id} id={id} disabled={disabled || ids.length < 2} registry={registry} onBinding={onBinding} />)}
  </SortableContext></DndContext>;
}
function SensorRow({ id, disabled, registry, onBinding }: {
  id: number; disabled: boolean; registry: CourseDragRegistry; onBinding: (id: number, binding: CourseDragBinding | null) => void;
}) {
  const sortable = useSortable({ id, disabled });
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transition, isDragging } = sortable;
  const transform = CSS.Transform.toString(sortable.transform);
  useLayoutEffect(() => {
    setNodeRef(registry.row(id)); setActivatorNodeRef(registry.handle(id));
    return () => { setNodeRef(null); setActivatorNodeRef(null); };
  }, [registry, id, setNodeRef, setActivatorNodeRef]);
  useLayoutEffect(() => {
    onBinding(id, { attributes, listeners: listeners ?? {}, style: { transform, transition, opacity: isDragging ? 0.5 : 1 }, dragging: isDragging });
  }, [id, attributes, listeners, transform, transition, isDragging, onBinding]);
  useLayoutEffect(() => () => { onBinding(id, null); }, [id, onBinding]);
  return null;
}

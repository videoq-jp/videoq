import type { ComponentProps, CSSProperties, DOMAttributes } from 'react';

export type CourseDragBinding = {
  attributes: ComponentProps<'button'>;
  listeners: Pick<DOMAttributes<HTMLButtonElement>, 'onPointerDown' | 'onKeyDown'>;
  style: CSSProperties;
  dragging: boolean;
};

/** Mounted DOM stays in the presentation tree while sensor controllers can load separately. */
export function courseDragRegistry() {
  const rows = new Map<number, HTMLLIElement>();
  const handles = new Map<number, HTMLButtonElement>();
  let owner: Document | null = null;
  return {
    document: () => owner,
    row: (id: number) => rows.get(id) ?? null,
    handle: (id: number) => handles.get(id) ?? null,
    attachRow(id: number, node: HTMLLIElement | null) { if (node) { owner = node.ownerDocument; rows.set(id, node); } else rows.delete(id); },
    attachHandle(id: number, node: HTMLButtonElement | null) { if (node) { owner = node.ownerDocument; handles.set(id, node); } else handles.delete(id); },
  };
}
export type CourseDragRegistry = ReturnType<typeof courseDragRegistry>;

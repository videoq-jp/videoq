import type { ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ViewerActionsMenuController } from './ViewerActionsMenuController';

/** A compact disclosure for viewer actions; its items use the shared MenuList. */
export function ViewerActionsMenu({ label, children }: { label: string; children: ReactNode }) {
  return <ViewerActionsMenuController template={<Button type="button" variant="outline" size="sm" aria-label={label} className="min-h-11 min-w-11 px-3">
    <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
  </Button>}>{children}</ViewerActionsMenuController>;
}

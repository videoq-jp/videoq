import type { ReactNode } from 'react';
import { buttonVariants } from '../components/ui/button-styles';
import { cn } from '../lib/digital-agency/cn';
import { ApplicationLink } from './ApplicationLink';

/** Button presentation is calculated on the server; only navigation is hydrated. */
export function ServerButtonLink({ to, variant = 'solid', className, reloadDocument, children }: {
  to: string; variant?: 'solid' | 'outline'; className?: string; reloadDocument?: boolean; children: ReactNode;
}) {
  const style = cn(buttonVariants({ variant, size: 'md' }), className);
  return reloadDocument ? <a href={to} data-slot="button" className={style}>{children}</a>
    : <ApplicationLink to={to} data-slot="button" className={style}>{children}</ApplicationLink>;
}

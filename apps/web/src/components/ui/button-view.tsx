import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import type { VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/digital-agency/cn';
import { buttonVariants } from './button-styles';

export type ButtonViewProps = React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean };
/** Stateless Button presentation, also usable by Server Components. */
export const ButtonView = React.forwardRef<HTMLButtonElement, ButtonViewProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return <Comp ref={ref} data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
  },
);
ButtonView.displayName = 'ButtonView';

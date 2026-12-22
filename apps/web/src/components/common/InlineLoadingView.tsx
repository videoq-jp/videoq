import { ProgressIndicator, ProgressIndicatorSpinner } from '@/components/ui/progress-indicator';
import { cn } from '@/lib/digital-agency/cn';

const spinner = <ProgressIndicatorSpinner size="sm" className="shrink-0" />;

export function InlineLoadingView({ label, className }: { label: string; className?: string }) {
  return <ProgressIndicator type="inlined" aria-label={label} className={cn('justify-start', className)}>
    {spinner}
    <span>{label}</span>
  </ProgressIndicator>;
}

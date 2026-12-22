import { useId, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ViewerPlayerHeading } from './ViewerPlayerHeading';
import { ViewerPlayerFrameView } from './ViewerPlayerFrameView';
import { Button } from '@/components/ui/button';

/** Keep playback mounted when making more room for a question on small screens. */
export function ViewerPlayerFrame({ title, expanded, onExpandedChange, children }: {
  title: string; expanded: boolean; onExpandedChange: (expanded: boolean) => void; children: ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();
  return <ViewerPlayerFrameView
    viewport={<div id={id} className={expanded ? '' : 'hidden lg:block'}>{children}</div>}
    heading={<ViewerPlayerHeading title={title} />}
    toggle={<Button type="button" variant="text" size="xs" className="min-h-11 shrink-0 px-2 lg:hidden"
        aria-expanded={expanded} aria-controls={id} onClick={() => onExpandedChange(!expanded)}>
        {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
        {t(expanded ? 'videos.shared.hidePlayer' : 'videos.shared.showPlayer')}
      </Button>}
  />;
}

import { useTranslation } from 'react-i18next';
import { InlineLoading } from '@/components/common/InlineLoading';
import { ViewerPlayerFrame } from './ViewerPlayerFrame';
import { VIEWER_PLAYER_FRAME_CLASS } from '@/components/layout/layoutTokens';

/** Same playback geometry before metadata and media are available. */
export function ViewerPlayerLoading({ expanded = true, onExpandedChange = () => {} }: {
  expanded?: boolean; onExpandedChange?: (expanded: boolean) => void;
}) {
  const { t } = useTranslation();
  return <ViewerPlayerFrame title={t('videos.shared.playerPlaceholder')} expanded={expanded} onExpandedChange={onExpandedChange}>
    <div data-player-loading className={`flex items-center justify-center bg-solid-gray-50 ${VIEWER_PLAYER_FRAME_CLASS}`}>
      <InlineLoading />
    </div>
  </ViewerPlayerFrame>;
}

import { gettingStartedState, STEP_ORDER, type StepKey, type GettingStartedProgress } from '@/application/getting-started';
export type { GettingStartedProgress } from '@/application/getting-started';
import { useState } from 'react';
import { InlineLoading } from '@/components/common/InlineLoading';
import { useTranslation } from 'react-i18next';
import { Link } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { GettingStartedGuideView } from './GettingStartedGuideView';
import { BrowseDisclosure } from '../browse/BrowseDisclosure';

interface GettingStartedGuideProps {
  userId: string;
  collapsed?: boolean;
  progress: GettingStartedProgress;
  /** The user's own course, once there is one. */
  courseHref: string | null;
  onUpload: () => void;
}

const dismissedKey = (userId: string) => `videoq:getting-started-dismissed:${userId}`;

function readDismissed(userId: string): boolean {
  try {
    return window.localStorage.getItem(dismissedKey(userId)) === '1';
  } catch {
    return false;
  }
}

export function GettingStartedGuide({ userId, progress, courseHref, onUpload, collapsed = false }: GettingStartedGuideProps) {
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState(() => readDismissed(userId));

  const { done, currentKey, isWaiting } = gettingStartedState(progress);

  if (dismissed || !currentKey) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(dismissedKey(userId), '1');
    } catch {
      // Storage can be unavailable (private mode); hiding for this visit is enough.
    }
    setDismissed(true);
    if (collapsed) document.querySelector<HTMLButtonElement>('[data-library-action="upload"]')?.focus();
  };

  const renderAction = (key: StepKey) => {
    switch (key) {
      case 'upload':
        return (
          <Button type="button" variant={collapsed ? "outline" : "solid"} size="md" onClick={onUpload}>
            {t('home.gettingStarted.steps.upload.action')}
          </Button>
        );
      case 'transcribe':
        return (
          <Button asChild variant="outline" size="md">
            <Link href="/videos">{t('home.gettingStarted.steps.transcribe.action')}</Link>
          </Button>
        );
      case 'course':
        // An empty course already exists: send the user there to add videos.
        return (
          <Button asChild variant={collapsed ? "outline" : "solid"} size="md">
            <Link href={courseHref ?? '/videos/courses'}>
              {t(courseHref ? 'home.gettingStarted.steps.course.addVideosAction' : 'home.gettingStarted.steps.course.action')}
            </Link>
          </Button>
        );
      case 'ask':
        return (
          <Button asChild variant={collapsed ? "outline" : "solid"} size="md">
            <Link href={courseHref ?? '/videos/courses'}>{t('home.gettingStarted.steps.ask.action')}</Link>
          </Button>
        );
    }
  };

  const content = <GettingStartedGuideView
    title={t('home.gettingStarted.title')} dismissControl={<Button type="button" variant="text" size="sm" onClick={dismiss}>{t('home.gettingStarted.dismiss')}</Button>}
    stepLabel={t('home.gettingStarted.stepLabel')} completedLabel={t('home.gettingStarted.completed')}
    steps={Object.fromEntries(STEP_ORDER.map(key => [key, { title: t(`home.gettingStarted.steps.${key}.title`), description: t(`home.gettingStarted.steps.${key}.description`) }])) as Record<StepKey, { title: string; description: string }>}
    currentKey={currentKey} done={done} isWaiting={isWaiting} waitingContent={<InlineLoading message={t('home.gettingStarted.processing')} />} action={renderAction(currentKey)}
  />;
  return collapsed ? <div className="mb-6"><BrowseDisclosure title={t('home.gettingStarted.title')}>{content}</BrowseDisclosure></div> : content;
}

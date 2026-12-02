import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { CourseDialogCancel, CourseDialogRetry } from './CourseDetailControls';
import { ButtonView } from '../components/ui/button-view';
import { InlineLoadingView } from '../components/common/InlineLoadingView';
import { MessageAlert } from '../components/common/MessageAlert';
const loadingCache = new WeakMap<TFunction, ReactNode>();
export function courseLoadingView(t: TFunction) {
  const existing = loadingCache.get(t); if (existing) return existing;
  const view = <InlineLoadingView label={t('common.messages.loading')} />;
  loadingCache.set(t, view); return view;
}
const cache = new WeakMap<TFunction, { loading: ReactNode; failure: ReactNode }>();
/** Immutable translated presentation only. Reusing nodes lets Flight reference them once. */
export function courseDialogFallbacks(t: TFunction) {
  const existing = cache.get(t); if (existing) return existing;
  const cancel = <CourseDialogCancel template={<ButtonView type="button" variant="outline" size="sm">{t('common.actions.cancel')}</ButtonView>} />;
  const presentation = {
    loading: <div className="space-y-3">{courseLoadingView(t)}{cancel}</div>,
    failure: <div className="space-y-3"><MessageAlert type="error" message={t('common.messages.pageLoadFailed')} /><div className="flex gap-3">
      <CourseDialogRetry template={<ButtonView type="button" variant="outline" size="sm">{t('chat.retry')}</ButtonView>} />{cancel}</div></div>,
  };
  cache.set(t, presentation); return presentation;
}

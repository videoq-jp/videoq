import type { ComponentProps, ReactElement, ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { ButtonView } from '../components/ui/button-view';
import { InlineLoadingView } from '../components/common/InlineLoadingView';
const cache = new WeakMap<TFunction, { retry: ReactElement<ComponentProps<'button'>>; loading: ReactNode; qaLoading: ReactNode }>();
/** Immutable translated nodes can be referenced once in the Flight payload. */
export function sharedCourseFallbacks(t: TFunction) {
  let views = cache.get(t);
  if (!views) {
    views = { retry: <ButtonView type="button" variant="outline" size="sm">{t('chat.retry')}</ButtonView>,
      loading: <InlineLoadingView label={t('common.messages.loading')} />, qaLoading: <InlineLoadingView label={t('qa.loading')} /> };
    cache.set(t, views);
  }
  return views;
}

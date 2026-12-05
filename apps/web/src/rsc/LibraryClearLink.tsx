'use client';
import { useBrowseSearchReset } from '../components/browse/browse-search-context';
import { Link, type LinkProps } from 'react-router';

/** A results-frame clear action also discards an unsent toolbar draft. */
export function LibraryClearLink(props: LinkProps) {
  const search = useBrowseSearchReset();
  return <Link {...props} discover="none" prefetch="none" onClick={event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    search?.();
    const input = document.getElementById('videos-query');
    if (input instanceof HTMLInputElement) input.value = '';
    props.onClick?.(event);
  }} />;
}

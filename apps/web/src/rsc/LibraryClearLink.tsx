'use client';
import { Link, type LinkProps } from 'react-router';

/** A results-frame clear action also discards an unsent toolbar draft. */
export function LibraryClearLink(props: LinkProps) {
  return <Link {...props} discover="none" prefetch="none" onClick={event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const input = document.getElementById('videos-query');
    if (input instanceof HTMLInputElement) input.value = '';
    props.onClick?.(event);
  }} />;
}

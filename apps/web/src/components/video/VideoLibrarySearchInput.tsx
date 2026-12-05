'use client';
import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';

/** Keep the IME draft local; only confirmed text may change the search URL. */
export function VideoLibrarySearchInput({ value, label, onSearchChange }: {
  value: string; label: string; onSearchChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const composing = useRef(false);
  const published = useRef(value);
  useEffect(() => {
    if (!composing.current && value !== published.current) setDraft(value);
  }, [value]);
  const publish = (text: string) => {
    published.current = text;
    onSearchChange(text);
  };
  return <Input className="pl-12" blockSize="md" aria-label={label} name="q" type="search" value={draft}
    onCompositionStart={() => { composing.current = true; }}
    onCompositionEnd={event => {
      composing.current = false;
      setDraft(event.currentTarget.value);
      publish(event.currentTarget.value);
    }}
    onChange={event => {
      const text = event.currentTarget.value;
      setDraft(text);
      if (!composing.current) publish(text);
    }} />;
}

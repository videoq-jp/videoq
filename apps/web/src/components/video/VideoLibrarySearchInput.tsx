import { useState, type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';

/** Keep the IME draft local; only confirmed text may change the search URL. */
export function VideoLibrarySearchInput({ value, onSearchChange, ...props }: Omit<ComponentProps<typeof Input>, 'value' | 'onChange'> & {
  value: string; onSearchChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return <Input {...props} value={draft ?? value}
    onCompositionStart={event => setDraft(event.currentTarget.value)}
    onCompositionEnd={event => {
      setDraft(null);
      onSearchChange(event.currentTarget.value);
    }}
    onChange={event => {
      if (draft !== null || (event.nativeEvent as InputEvent).isComposing) setDraft(event.currentTarget.value);
      else onSearchChange(event.currentTarget.value);
    }} />;
}

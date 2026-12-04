'use client';
import { useId, useState, type ReactNode } from 'react';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

/** Filters only the available tag choices; selected video conditions remain unchanged. */
export function BrowseTagFilter({ label, emptyLabel, items }: {
  label: string; emptyLabel: string; items: { id: number; name: string; content: ReactNode }[];
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const normalized = query.normalize('NFKC').trim().toLocaleLowerCase();
  const matches = (name: string) => name.normalize('NFKC').toLocaleLowerCase().includes(normalized);
  return <div className="w-full min-w-0">
    <div className="mb-4 flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="search" name="tagQuery" blockSize="md" className="w-full sm:max-w-sm"
        value={query} onChange={event => setQuery(event.target.value)} />
    </div>
    <div className="flex max-h-80 min-w-0 flex-wrap items-center gap-4 overflow-y-auto overscroll-contain p-2">
      {items.map(item => <div key={item.id} hidden={!matches(item.name)} className="max-w-full">{item.content}</div>)}
    </div>
    <p role="status" className="text-std-16N-170">{items.some(item => matches(item.name)) ? '' : emptyLabel}</p>
  </div>;
}

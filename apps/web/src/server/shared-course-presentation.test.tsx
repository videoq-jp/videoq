import { renderToStaticMarkup } from 'react-dom/server';
import type { TFunction } from 'i18next';
import { fixtureVideo } from '../../scripts/performance-fixtures.mjs';
import { StatusBadgeView } from '../components/common/StatusBadgeView';
import { sharedCourseVideoRows } from './shared-course-presentation.server';

const t = ((key: string) => key) as TFunction;
it.each([false, true])('preserves the original shared row markup and status badges, selected=%s', selected => {
  for (const status of ['completed', 'processing', 'error'] as const) {
    const title = '<img src=x> Shared title';
    const row = sharedCourseVideoRows([{ ...fixtureVideo, order: 0, status, title }], t)[0];
    // Golden markup from the pre-migration SharePage VideoItem.
    const original = <button type="button" aria-pressed={selected}
      className={`flex w-full items-center gap-2 p-3 text-left rounded-8 transition-colors app-focus ${selected ? 'border-l-4 border-key-900 bg-key-50' : 'hover:bg-solid-gray-50'}`}>
      <span className="flex-1 min-w-0"><span className={`block truncate ${selected ? 'text-std-17B-170 text-key-900' : 'text-std-17N-170 text-solid-gray-800'}`}>{title}</span>
        <StatusBadgeView status={status} label={`common.status.${status}`} size="xs" className="mt-1 ml-0" />
      </span>
    </button>;
    expect(renderToStaticMarkup(selected ? row.active : row.inactive)).toBe(renderToStaticMarkup(original));
    expect(Object.keys(row)).toEqual(['id', 'active', 'inactive']);
    expect(JSON.stringify(row)).not.toMatch(/transcript|uploaded_at|source_type/);
  }
});

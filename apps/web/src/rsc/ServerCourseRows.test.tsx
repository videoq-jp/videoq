import { cloneElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { CourseListItem } from '@videoq/trpc';
import type { TFunction } from 'i18next';
import { serverCourseRows } from './ServerCourseRows';
import { CourseOrdering } from './CourseOrdering';
vi.unmock('react-router');
const courses: CourseListItem[] = [
  { id: 1, name: 'First owned', description: '', display_order: 0, created_at: '2026-01-01', video_count: 3, access_role: 'owner' },
  { id: 2, name: 'Joined course', description: 'Member description', display_order: 1, created_at: '2026-01-01', video_count: 4, access_role: 'member' },
  { id: 3, name: 'Second owned', description: 'Owner description', display_order: 2, created_at: '2026-01-01', video_count: 1, access_role: 'owner' },
];
const t = ((key: string, options?: { name?: string; count?: number }) => `${key}${options?.name ? ` ${options.name}` : options?.count !== undefined ? ` ${options.count}` : ''}`) as TFunction;
describe('shared server course row presentation', () => {
  it('keeps the original title button markup and renders course text as text', () => {
    const name = '<img src=x onerror=alert(1)> & course';
    const description = '<script>unexpected()</script>';
    const rows = serverCourseRows([{ ...courses[1], name, description }], 'ja', t);
    const router = createMemoryRouter([{ path: '/', element: <ul>{rows.joined.map(row => cloneElement(row.content, { key: row.id }))}</ul> }]);
    const { container } = render(<RouterProvider router={router} />);
    const button = screen.getByRole('button', { name: `${name}${description}` });
    expect(button.outerHTML).toBe('<button type="button" class="min-w-0 flex-1 text-left focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-black focus-visible:bg-yellow-300"><span class="block truncate text-std-17B-170 text-solid-gray-800 hover:underline">&lt;img src=x onerror=alert(1)&gt; &amp; course</span><span class="mt-1 block truncate text-std-17N-170 text-solid-gray-600">&lt;script&gt;unexpected()&lt;/script&gt;</span></button>');
    expect(container.querySelector('img, script')).toBeNull();
  });

  it.each(['ja', 'en'] as const)('retains row content and sorting only for owners: %s', async locale => {
    const rows = serverCourseRows(courses, locale, t);
    expect(rows.owned.map(row => row.id)).toEqual([1, 3]); expect(rows.joined.map(row => row.id)).toEqual([2]);
    const router = createMemoryRouter([{ path: '/', element: <><CourseOrdering rows={rows.owned} locale={locale} list={<ul aria-label="Owned" />} failure={null} /><ul aria-label="Joined">{rows.joined.map(row => cloneElement(row.content, { key: row.id }))}</ul></> }, { path: '*', element: <p>Detail</p> }], { initialEntries: ['/'] });
    render(<RouterProvider router={router} />);
    expect(screen.getByText('common.messages.noDescription')).toBeVisible();
    expect(screen.getByText('Owner description')).toBeVisible(); expect(screen.getByText('Member description')).toBeVisible();
    expect(screen.getByText('videos.courses.videoCount 3')).toBeVisible();
    expect(screen.getAllByLabelText('videos.courses.dragHandle')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'videos.courses.moveUp First owned' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'videos.courses.moveDown Second owned' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'videos.courses.open Second owned' })).toBeVisible();
    const joined = screen.getByRole('list', { name: 'Joined' });
    expect(within(joined).queryByLabelText('videos.courses.dragHandle')).not.toBeInTheDocument();
    expect(within(joined).getByText('videos.courses.memberBadge')).toBeVisible();
    expect(within(joined).queryByRole('button', { name: /moveUp|moveDown/ })).not.toBeInTheDocument();
    await act(async () => { fireEvent.click(within(joined).getByRole('button', { name: /^Joined course/ })); });
    await waitFor(() => expect(router.state.location.pathname).toBe(`${locale === 'en' ? '/en' : ''}/videos/courses/2`));
  });
});

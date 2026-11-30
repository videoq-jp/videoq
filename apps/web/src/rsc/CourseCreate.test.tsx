import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import { CourseCreate, CourseCreateButton } from './CourseCreate';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
vi.unmock('react-router');
vi.mock('./CourseCreateDialog', () => ({ default: ({ locale, onClose }: { locale: string; onClose: () => void }) => <section aria-label="Create dialog"><p>{locale}</p><button onClick={onClose}>Close dialog</button></section> }));
afterEach(cleanup);
function createApp(locale: 'ja' | 'en') {
  const loader = vi.fn(() => null);
  const router = createMemoryRouter([{ path: '/courses', loader, element: <CourseCreate locale={locale} loadingLabel="Loading" failureLabel="Unavailable" retryLabel="Retry"><CourseCreateButton><button className="original-button">Create course</button></CourseCreateButton><CourseCreateButton><button>Create first course</button></CourseCreateButton></CourseCreate> }], {
    initialEntries: ['/courses'], hydrationData: { loaderData: { '0': null } },
  });
  return { router, loader };
}
describe('prepared course creation controls', () => {
  it('does not render the dialog in initial server HTML', () => {
    const { router } = createApp('en');
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html).toContain('original-button');
    expect(html).not.toContain('Create dialog');
  });
  it.each(['ja', 'en'] as const)('checks the root owner before opening, restores focus and revalidates on close: %s', async locale => {
    const { router, loader } = createApp(locale);
    render(<RouterProvider router={router} />);
    const check = vi.fn(() => expect(screen.queryByLabelText('Create dialog')).not.toBeInTheDocument());
    window.addEventListener(SESSION_CHECK_EVENT, check);
    try {
      const button = screen.getByRole('button', { name: 'Create first course' });
      await act(async () => { fireEvent.click(button); });
      expect(check).toHaveBeenCalledTimes(1);
      expect(await screen.findByLabelText('Create dialog')).toHaveTextContent(locale);
      expect(loader).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
      await waitFor(() => expect(loader).toHaveBeenCalledTimes(1));
      expect(button).toHaveFocus();
      expect(screen.queryByLabelText('Create dialog')).not.toBeInTheDocument();
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Create course' })); });
      expect(await screen.findByLabelText('Create dialog')).toBeVisible();
      expect(check).toHaveBeenCalledTimes(2);
    } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { LibraryActionButton, LibraryDialogsProvider } from './LibraryActions';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
vi.unmock('react-router');
const failures = vi.hoisted(() => ({ enabled: false }));
vi.mock('./LibraryDialogs', () => ({ default: ({ onClose }: { onClose: () => void }) => { if (failures.enabled) throw new Error('Private module details'); return <div role="dialog"><button onClick={onClose}>Close dialog</button></div>; } }));
const labels = { upload: 'Upload', tags: 'Manage tags', loading: 'Loading', failure: 'Unavailable', retry: 'Retry' };
function Location() { const value = useLocation(); return <p data-testid="location">{value.pathname + value.search}</p>; }
function mount(path = '/videos') {
  const router = createMemoryRouter([{ path: '/videos', element: <><LibraryDialogsProvider locale="en" labels={labels}><LibraryActionButton kind="upload"><button>Upload</button></LibraryActionButton><LibraryActionButton kind="tags"><button>Manage tags</button></LibraryActionButton></LibraryDialogsProvider><Location /></> }], { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
}
afterEach(() => { cleanup(); failures.enabled = false; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('library operation islands', () => {
  it.each(['Upload', 'Manage tags'])('restores the initiating control after closing %s', async name => {
    mount();
    const trigger = screen.getByRole('button', { name });
    trigger.focus(); fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole('button', { name: 'Close dialog' }));
    await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(trigger).toHaveFocus(); });
  });

  it('opens direct upload URLs, then clears only upload and retains search state', async () => {
    const check = vi.fn();
    window.addEventListener(SESSION_CHECK_EVENT, check);
    try { mount('/videos?upload=true&q=lecture&tags=2'); }
    finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
    expect(check).toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByRole('button', { name: 'Close dialog' }));
    await waitFor(() => { expect(screen.getByTestId('location')).toHaveTextContent('/videos?q=lecture&tags=2'); });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload' })).toHaveFocus();
  });
  it('keeps a failed operation import local and offers document recovery', async () => {
    failures.enabled = true;
    const reload = vi.fn(); vi.stubGlobal('location', { reload });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mount(); fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');
    expect(screen.queryByText('Private module details')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

});

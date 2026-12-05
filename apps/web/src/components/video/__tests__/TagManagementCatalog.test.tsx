import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TagManagementModal } from '../TagManagementModal'

// Use the real catalog hook and query client; only the API response is controlled.
it('reloads a failed catalog without stealing focus from another page action', async () => {
  const response = {
    data: [{ id: 1, name: 'Recovered tag', color: 'blue', video_count: 0, created_at: '2026-12-05' }],
    meta: { total: 1, limit: 100, offset: 0 },
  }
  let finish!: (value: typeof response) => void
  const pending = new Promise<typeof response>(resolve => { finish = resolve })
  const list = vi.fn().mockRejectedValueOnce(new Error('Catalog unavailable')).mockReturnValue(pending)
  globalThis.__setTrpcHandler('tags.list', () => list())
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    render(<><button type="button">Other page action</button><TagManagementModal inline isOpen onClose={vi.fn()} /></>)
    expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable')
    expect(screen.queryByText('tags.selector.noTags')).not.toBeInTheDocument()
    const retry = screen.getByRole('button', { name: 'tagEditing:retryCatalog' })
    retry.focus()
    fireEvent.click(retry)
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(retry).toHaveAttribute('aria-busy', 'true')
    const outside = screen.getByRole('button', { name: 'Other page action' })
    outside.focus()
    await act(async () => { finish(response) })
    expect(await screen.findByText('Recovered tag')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'tagEditing:retryCatalog' })).not.toBeInTheDocument()
    expect(outside).toHaveFocus()
    expect(list).toHaveBeenCalledTimes(2)
  } finally {
    log.mockRestore()
  }
})

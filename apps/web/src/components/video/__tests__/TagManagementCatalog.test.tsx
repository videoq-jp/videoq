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

it('returns to the renamed tag after the real cache reorders the catalog', async () => {
  let rows = [
    { id: 1, name: 'Zeta', color: 'blue', video_count: 0, created_at: '2026-12-05' },
    { id: 2, name: 'Middle', color: 'green', video_count: 0, created_at: '2026-12-05' },
  ]
  const rename = vi.fn().mockImplementation(({ id, name }: { id: number; name: string }) => {
    const updated = { ...rows.find(tag => tag.id === id)!, name }
    rows = rows.map(tag => tag.id === id ? updated : tag)
    return updated
  })
  globalThis.__setTrpcHandler('tags.list', () => ({ data: rows, meta: { total: rows.length, limit: 100, offset: 0 } }))
  globalThis.__setTrpcHandler('tags.update', input => rename(input))
  render(<TagManagementModal inline isOpen onClose={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'tagEditing:rename: Zeta' }))
  const input = screen.getByRole('textbox', { name: 'tags.create.nameLabel' })
  expect(input).toHaveFocus()
  fireEvent.change(input, { target: { value: '  Alpha  ' } })
  fireEvent.submit(input.closest('form')!)
  const renamed = await screen.findByRole('button', { name: 'tagEditing:rename: Alpha' })
  await waitFor(() => expect(renamed).toHaveFocus())
  expect(screen.getAllByRole('button', { name: /tagEditing:rename:/ }).map(button => button.getAttribute('aria-label')))
    .toEqual(['tagEditing:rename: Alpha', 'tagEditing:rename: Middle'])
  expect(rename).toHaveBeenCalledTimes(1)
  expect(rename).toHaveBeenCalledWith({ id: 1, name: 'Alpha' })
})

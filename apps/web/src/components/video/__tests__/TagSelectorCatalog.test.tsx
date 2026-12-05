import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TagSelector } from '../TagSelector'
import { useState } from 'react'

it('shows pending selected values without treating unavailable names as an empty selection', () => {
  const toggle = vi.fn()
  const create = vi.fn()
  const tags = [{ id: 1, name: 'Selected tag', color: 'blue', created_at: '2026-12-05' }]
  const { rerender } = render(<TagSelector browse processing tags={tags} selectedTagIds={[1, 2]} onToggle={toggle} onCreateNew={create} />)
  expect(screen.getByText('Selected tag')).toBeVisible()
  expect(screen.getByText(/tags.selector.selectedUnavailable/)).toBeVisible()
  expect(screen.queryByText('tags.selector.noneSelected')).not.toBeInTheDocument()
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  rerender(<TagSelector browse tags={tags} selectedTagIds={[1, 2]} onToggle={toggle} onCreateNew={create} />)
  expect(screen.getByRole('checkbox', { name: 'Selected tag' })).toBeChecked()
  expect(toggle).not.toHaveBeenCalled()
  expect(create).not.toHaveBeenCalled()
})

it('preserves an outside focus target and selected tags when reloading finishes', async () => {
  let finish!: (success: boolean) => void
  const retry = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve }))
  const onToggle = vi.fn()
  const tags = [{ id: 1, name: 'Selected tag', color: 'blue', video_count: 1, created_at: '2026-12-05' }]
  const view = (error: string | null) => <>
    <button type="button">Other form action</button>
    <TagSelector browse tags={tags} selectedTagIds={[1]} onToggle={onToggle} catalog={{ loading: false, error, retry }} />
  </>
  const { rerender } = render(view('Catalog unavailable'))
  const reload = screen.getByRole('button', { name: 'tags.selector.retry' })
  reload.focus()
  fireEvent.click(reload)
  expect(retry).toHaveBeenCalledTimes(1)
  const outside = screen.getByRole('button', { name: 'Other form action' })
  outside.focus()
  await act(async () => {
    rerender(view(null))
    finish(true)
  })
  await waitFor(() => expect(screen.queryByRole('button', { name: 'tags.selector.retry' })).not.toBeInTheDocument())
  expect(outside).toHaveFocus()
  expect(screen.getByRole('checkbox', { name: 'Selected tag' })).toBeChecked()
  expect(onToggle).not.toHaveBeenCalled()
})

it('keeps a controlled tag selection in sync with its checkbox', () => {
  const toggle = vi.fn()
  function Fixture() {
    const [selected, setSelected] = useState<number[]>([])
    return <TagSelector browse tags={[{ id: 1, name: 'Choice', color: 'blue', created_at: '2026-12-05' }]} selectedTagIds={selected}
      onToggle={id => {
        toggle(id)
        setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
      }} />
  }
  render(<Fixture />)
  const checkbox = screen.getByRole('checkbox', { name: 'Choice' })
  fireEvent.click(checkbox)
  expect(checkbox).toBeChecked()
  fireEvent.click(checkbox)
  expect(checkbox).not.toBeChecked()
  expect(toggle).toHaveBeenCalledTimes(2)
  expect(toggle).toHaveBeenNthCalledWith(1, 1)
  expect(toggle).toHaveBeenNthCalledWith(2, 1)
})

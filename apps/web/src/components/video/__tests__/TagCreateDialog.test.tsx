import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TagCreateDialog } from '../TagCreateDialog'
import { DEFAULT_TAG_CHIP_COLOR } from '@/lib/tagColors'

function Fixture({ inline, onCreate, onClose }: {
  inline: boolean
  onCreate: (name: string, color: string) => Promise<void>
  onClose: () => void
}) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" onClick={() => setOpen(true)}>New tag</button>
    <TagCreateDialog inline={inline} isOpen={open} onCreate={onCreate} onClose={() => { onClose(); setOpen(false) }} />
  </>
}

function openForm() {
  const opener = screen.getByRole('button', { name: 'New tag' })
  opener.focus()
  fireEvent.click(opener)
  return opener
}

it('validates, cancels, and retries a page tag form without losing the selected color', async () => {
  const create = vi.fn().mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue(undefined)
  const close = vi.fn()
  render(<Fixture inline onCreate={create} onClose={close} />)
  const opener = openForm()
  const name = () => screen.getByRole('textbox', { name: 'tags.create.nameLabel' })
  const submit = () => fireEvent.submit(name().closest('form')!)
  submit()
  expect(name()).toHaveAccessibleDescription(expect.stringContaining('tags.create.nameRequired'))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(name()).toHaveFocus()
  expect(create).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'common.actions.cancel' }))
  expect(opener).toHaveFocus()
  openForm()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(name()).toHaveValue('')
  fireEvent.change(name(), { target: { value: '  Work  ' } })
  fireEvent.click(screen.getByRole('radio', { name: /green/ }))
  submit()
  expect(await screen.findByRole('alert')).toHaveTextContent('tags.create.failed')
  expect(name()).toHaveValue('  Work  ')
  expect(screen.getByRole('radio', { name: /green/ })).toBeChecked()
  submit()
  await waitFor(() => expect(screen.queryByRole('region')).not.toBeInTheDocument())
  expect(create).toHaveBeenCalledTimes(2)
  expect(create).toHaveBeenLastCalledWith('Work', 'green')
  expect(close).toHaveBeenCalledTimes(2)
  expect(opener).toHaveFocus()
  openForm()
  expect(name()).toHaveValue('')
  expect(screen.getByRole('radio', { checked: true })).toHaveAttribute('value', DEFAULT_TAG_CHIP_COLOR)
})

it('preserves explicit creation in the default dialog for existing callers', async () => {
  const create = vi.fn().mockResolvedValue(undefined)
  const close = vi.fn()
  render(<Fixture inline={false} onCreate={create} onClose={close} />)
  const opener = openForm()
  const input = screen.getByRole('textbox', { name: 'tags.create.nameLabel' })
  expect(input.closest('form')).toBeNull()
  expect(screen.getByRole('button', { name: 'common.actions.create' })).toBeDisabled()
  fireEvent.change(input, { target: { value: 'Basic' } })
  fireEvent.click(screen.getByRole('button', { name: 'common.actions.create' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(create).toHaveBeenCalledWith('Basic', DEFAULT_TAG_CHIP_COLOR)
  expect(create).toHaveBeenCalledTimes(1)
  expect(close).toHaveBeenCalledTimes(1)
  expect(opener).toBeInTheDocument()
  // Chromium stories cover native dialog focus restoration; jsdom's shim only changes `open`.
})

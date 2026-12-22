import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tabs, nextTabIndex } from '@/components/ui/tabs'

type Id = 'chat' | 'history' | 'overview'
const items = [
  { id: 'chat', label: 'チャット' },
  { id: 'history', label: '履歴' },
  { id: 'overview', label: '概要' },
] as const

function Harness({ disabled = false }: { disabled?: boolean }) {
  const [value, setValue] = useState<Id>('chat')
  return <Tabs items={items} value={value} onChange={setValue} label="表示の切替" idPrefix="t" disabled={disabled} />
}

const tab = (name: string) => screen.getByRole('tab', { name })

describe('Tabs', () => {
  it('exposes a named tablist with only the selected tab in the tab order', () => {
    render(<Harness />)

    expect(screen.getByRole('tablist', { name: '表示の切替' })).toBeInTheDocument()
    expect(tab('チャット')).toHaveAttribute('aria-selected', 'true')
    expect(tab('チャット')).toHaveAttribute('tabindex', '0')
    expect(tab('履歴')).toHaveAttribute('aria-selected', 'false')
    expect(tab('履歴')).toHaveAttribute('tabindex', '-1')
    expect(tab('履歴')).toHaveAttribute('aria-controls', 't-panel-history')
  })

  it('moves focus and selection with ArrowRight, ArrowLeft, Home and End', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.tab()
    expect(tab('チャット')).toHaveFocus()

    await user.keyboard('{ArrowRight}')
    expect(tab('履歴')).toHaveFocus()
    expect(tab('履歴')).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{End}')
    expect(tab('概要')).toHaveFocus()
    expect(tab('概要')).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{ArrowRight}')
    expect(tab('チャット')).toHaveFocus()

    await user.keyboard('{ArrowLeft}')
    expect(tab('概要')).toHaveFocus()

    await user.keyboard('{Home}')
    expect(tab('チャット')).toHaveFocus()
    expect(tab('チャット')).toHaveAttribute('aria-selected', 'true')
  })

  it('selects a tab on click', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(tab('概要'))

    expect(tab('概要')).toHaveAttribute('aria-selected', 'true')
    expect(tab('チャット')).toHaveAttribute('tabindex', '-1')
  })

  it('does not respond to the keyboard when disabled', async () => {
    const user = userEvent.setup()
    render(<Harness disabled />)

    await user.tab()
    await user.keyboard('{ArrowRight}')

    expect(tab('チャット')).toHaveAttribute('aria-selected', 'true')
    expect(tab('チャット')).toBeDisabled()
  })
})

describe('nextTabIndex', () => {
  it('wraps around and ignores unrelated keys', () => {
    expect(nextTabIndex(3, 2, 'ArrowRight')).toBe(0)
    expect(nextTabIndex(3, 0, 'ArrowLeft')).toBe(2)
    expect(nextTabIndex(3, 1, 'Home')).toBe(0)
    expect(nextTabIndex(3, 1, 'End')).toBe(2)
    expect(nextTabIndex(3, 1, 'a')).toBeUndefined()
    expect(nextTabIndex(0, 0, 'ArrowRight')).toBeUndefined()
  })
})

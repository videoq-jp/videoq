import { memo, useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { SharedQaOutputContext, SharedQaPresentation } from './SharedQaPresentation';
import type { SharedQaOutput, SharedQaOutputTarget } from './shared-qa-presentation-contract';

afterEach(cleanup);
it('invalidates a previous lease on replacement, pause and unmount', () => {
  let current: SharedQaOutput | null = null;
  const target: SharedQaOutputTarget = next => { current = typeof next === 'function' ? next(current) : next; };
  const view = (enabled: boolean, text: string) => <SharedQaOutputContext value={target}><SharedQaPresentation enabled={enabled}>{text}</SharedQaPresentation></SharedQaOutputContext>;
  const root = render(view(true, 'Old')); const old = current!;
  expect(old.current()).toBe(true); root.rerender(view(true, 'New'));
  const next = current!; expect(old.current()).toBe(false); expect(next.current()).toBe(true);
  root.rerender(view(false, 'Hidden')); expect(next.current()).toBe(false); expect(current!.current()).toBe(false);
  root.unmount(); expect(current).toBeNull();
});
it('clears only its own output when a safe replacement has already published', () => {
  let current: SharedQaOutput | null = null;
  const target: SharedQaOutputTarget = next => { current = typeof next === 'function' ? next(current) : next; };
  const root = render(<SharedQaOutputContext value={target}><SharedQaPresentation>Private</SharedQaPresentation></SharedQaOutputContext>);
  const previous = current!, replacement = { view: 'Loading', current: () => true };
  target(replacement); root.unmount(); expect(previous.current()).toBe(false); expect(current).toBe(replacement);
});
it('renders safe content directly without a bridge and publishes only one external copy with a bridge', () => {
  // Like PersistentSharedQa, the publisher does not consume its own output.
  const Publisher = memo(() => <SharedQaPresentation><p>Visible QA</p></SharedQaPresentation>);
  function View() {
    const [output, setOutput] = useState<SharedQaOutput | null>(null);
    return <SharedQaOutputContext value={setOutput}><Publisher />{output?.current() ? output.view : null}</SharedQaOutputContext>;
  }
  const direct = render(<SharedQaPresentation>Direct</SharedQaPresentation>); expect(screen.getByText('Direct')).toBeVisible(); direct.unmount();
  render(<View />); expect(screen.getAllByText('Visible QA')).toHaveLength(1);
});

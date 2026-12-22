# Writing web tests

## Find elements the way a user does

Unit tests and stories find elements by role and accessible name
(`getByRole`, `getByLabelText`, `getByText`), not by class names or DOM structure.
Then a change that only touches styling or wrapper elements does not break tests.

ESLint warns on `querySelector` / `querySelectorAll` in tests and stories
(`no-restricted-syntax`), and the testing-library rules flag `container` and node access.

### When `querySelector` is allowed

Use it only when the element has no role or accessible name that a user could find, and
add `// eslint-disable-next-line no-restricted-syntax -- <reason>` on the line:

| Case | Example |
| --- | --- |
| Media without a role: `<video>`, `<audio>`, `<canvas>` | reading `video.src`, firing `canPlay` |
| Embedded third-party markup we do not control | KaTeX `annotation`, an `<iframe>` player |
| Scroll containers checked for `scrollTop` that have no landmark or name | the course details column |
| Security checks that must scan all markup | "no `<script>` or `<iframe>` was injected" |
| Infinite-scroll sentinels: an empty element watched by `IntersectionObserver`, with no role or name because it is not content | `data-testid="infinite-scroll-sentinel"` in the video library |

Do not use it for class names (`.fixed.top-16`), positional selectors (`main > div`) of
elements that have a role, or `data-*` attributes that mirror a role
(`[aria-roledescription="sortable"]` → `getAllByRole('button', { name: ... })`).
Stories may also look up a wrapper that the story itself renders for layout measurement
(`getByTestId('chat-panel-frame')`, `transcript-frame`): it has no role by design, and the
test id lives next to the measurement, not in production markup. Production components should be
found by role and accessible name instead (a delete button named `Delete: <tag>`, not `delete-tag-<id>`).
Avoid `toHaveClass` unless the class is the behavior under test (for example `invisible`
used to keep a mounted panel hidden); prefer `toBeVisible()`.

## Lint rules for tests

Tests also run `vitest/expect-expect`, `vitest/no-conditional-in-test`,
`testing-library/prefer-screen-queries` and the rest of `testing-library/flat/react`.
Violations that existed when the rules were added are recorded in
`eslint-suppressions.json` and do not fail `npm run lint`; new ones do.
After fixing recorded violations, run `npx eslint . --prune-suppressions` so the
baseline only shrinks. Do not add entries by hand.

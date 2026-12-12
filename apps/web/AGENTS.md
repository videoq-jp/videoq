# apps/web UI guidance for agents

- Before building or changing a screen, read `docs/design/ui-layout-principles.md` and pick one of its screen types (list, viewer, settings, creation flow, public page). Name the type in the PR body.
- Use `src/components/ui/` primitives (catalog: Storybook `UI/*`). Tabs are `src/components/ui/tabs.tsx`; viewer grid and player height are in `src/components/layout/layoutTokens.ts`. Do not hard-code these again.
- Toast for short results that may be missed, `MessageAlert` for errors and results that must stay, `ErrorText` for one field.
- Record design-system changes in `docs/design/design-system-changelog.md`; mark breaking ones `BREAKING`. Exceptions and ownership: `docs/design/design-system-governance.md`.

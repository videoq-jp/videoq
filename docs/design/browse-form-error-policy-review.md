# SPA form error review

Current product source:035ffdf1, verification snapshot792944d5 (2026-12-05). This records implemented behavior and remaining scope, not complete DADS or release approval.

| Entry point | Implemented behavior | Evidence and limits |
| --- | --- | --- |
| Inline course creation | eb461f52 translates a generic failure, explaining retained entries and explicit retry | Course-create Storybook18 and four updated normal SPA cases. Authorization-specific guidance is not established |
| Inline tag rename | 713f5e72 retains getApiError code in the hook; unknown/internal/timeout/gateway/unavailable errors use retry guidance; CONFLICT asks for a different name | Tag-management Storybook32 and eight normal SPA cases. Conflict cases correct the name before retrying; other business codes retain their messages |
| Tag management overall | Catalog/create/delete errors retain precedence over rename errors | They must not be mislabeled as rename failures. This change does not claim a complete translated taxonomy for all tag operations |
| Inline upload mutation | 035ffdf1 adds optional inlineFeedback for unknown/internal/timeout/gateway/unavailable failures | Seven-code unit matrix plus four updated normal SPA YouTube cases; entries and selections retained. FILE_TOO_LARGE params, monthly/storage limits and transfer failure preserve their dedicated mappings |
| Legacy dialogs | Existing message behavior remains the default | Inline policy is requested by VideoUploadModal only for its page form. It is not applied to chat or unrelated dialogs |

getApiError accepts native tRPC client errors and ApiError, preferring applicationCode then transport code. Classifiers use those codes, not private message text. Other business errors remain outside the new generic fallback rather than being silently reclassified as transient failures.

The source-specific suites and SPA evidence are linked from browse-verification-status.md. Earlier screenshots displaying fixture diagnostics are historical. Synthetic responses prove UI handling, not database uniqueness, backend persistence, real YouTube processing or physical input/accessibility conditions. Final full regression and remote HEAD CI remain separate requirements.

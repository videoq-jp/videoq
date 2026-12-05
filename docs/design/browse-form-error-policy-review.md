# SPA form error review

Source: 9fec3cb8, inspected 2026-12-05. This is a source review and remaining-work list, not a completed error-handling implementation.

| Entry point | Current behavior | Required distinction before changing it |
| --- | --- | --- |
| Inline course creation | eb461f52 translates a generic creation failure and preserves both fields | Current Storybook18 and four SPA cases cover failure/retry. Does not prove production persistence or all authorization errors |
| Tag rename | useRenameTag exposes the mutation Error.message as a string; TagManagementModal renders it | tags/core.ts converts TagNameConflictError to conflict. Preserve the duplicate-name distinction; do not convert every conflict into a transient retry instruction |
| Tag management overall | useTags combines catalog/create/delete error sources into one string, ahead of renameError | Catalog failure, creation failure and deletion failure must not be mislabeled as rename failure. Existing catalog retry UI has a distinct scope |
| Upload mutation | useVideoUpload maps FILE_TOO_LARGE, MONTHLY_UPLOAD_LIMIT_EXCEEDED, STORAGE_LIMIT_EXCEEDED and UPLOAD_TRANSFER_FAILED to translated keys; remaining errors use their message | Preserve these application-code mappings and params, compression cancellation and existing validation keys. An unknown/internal failure needs a generic localized fallback rather than replacing known guidance |

getApiError in lib/api-error.ts accepts native tRPC client errors and ApiError, preferring applicationCode then transport code. The conversion currently loses the native error object when a hook exposes only message; any classified UI implementation must retain the relevant structured code before converting to a string. Matching private error-message text is not an acceptable classifier.

Next regression evidence must exercise unknown/internal errors separately from duplicate tag names, existing upload limit/transfer codes, pending guards and retained selections. The previous synthetic SPA diagnostics remain evidence of the old behavior; they are not proof of a finished localized error policy. Legacy dialogs and chat must not be changed as an incidental consequence of a browse-only policy.

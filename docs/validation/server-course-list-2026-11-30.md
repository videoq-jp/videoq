# Server course list integration

Status: draft. Source `3df7dd10` connects Japanese and English course lists and isolated page resources to the RSC renderer. This is not completion of #1820 or the overall migration.

The original row presentation is shared with the legacy page. Owned rows retain DND pointer/keyboard sensors and up/down controls; joined rows remain outside owner ordering. Creation lazily imports the original modal and mutation. Initial and appended reads use request-local sessions and locale, return prepared rows, and preserve admission errors. Recoverable list outages retain the original notification and retry controls.

Actual Node rendering exposed a deferred-Flight-element bug that unit rendering did not cover. Prepared controls now traverse React children before cloning, allowing a deferred whole element to resolve/suspend. The normal SSR entry was restored after fixture-only diagnostics; no diagnostic logger is retained.

Validation under Node 26.13.1 / npm 12.2.3: final RSC build, typecheck and lint passed; nine focused unit files / 73 tests; 39 Node checks; 12 workerd checks plus the pre-existing pre-header HTTP disconnect TODO. The initial full application build passed before the prepared-element correction; the final correction was rebuilt through build:rsc and checked by typecheck. The full frontend unit suite has not been rerun at this integration.

The new course budget captures 24 owned rows and 24 immediately available sortable handles, plus initial Flight and discovery dependencies. Japanese is 192,508 B gzip and English 191,077 B, exceeding the unchanged 150,000 B private-route target. The initial closure has no forbidden Query/auth/translation/chart/conversion dependencies, but DND and repeated presentation still need reduction. The existing library routes remain below their cap in this capture. Do not accept this implementation on functionality alone or raise the target.

Remaining work: reduce initial DND/presentation cost while retaining the first pointer/keyboard gesture; implement and verify loaded-range retention across route history and locale changes; exercise mutation success/failure, focus and scroll using actual browser/RSC patches; measure CPU/transfer and run complete integration checks. Browser control remains handed to the user and was not resumed.

Evidence: `artifacts/server-course-list-2026-11-30/verification-initial.json` and `javascript-initial.json`. These are local synthetic/build/runtime checks, not production deployment or final visual acceptance.

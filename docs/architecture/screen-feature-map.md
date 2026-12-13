---
title: Screen, use case, and feature map
description: Which page file, component area, hooks, and application workflows each screen uses, and which areas are shared across screens. Evidence for feature-folder boundary rules.
---

# Screen, use case, and feature map

Status: draft for human review (issue #2032). Every row was derived from the code on `main` at commit `c3a761d1`; items marked **TODO(decision)** need a person and are intentionally left open.

Sources: `apps/web/src/App.tsx` (routes, `isOnprem` switches), `apps/web/src/pages/*.tsx`, `apps/web/src/components/*`, `apps/web/src/hooks/*`, `apps/web/src/application/*`, `docs/requirements/screen-transition-diagram.md` (URLs), `docs/requirements/use-case-diagram.md` (goals), `apps/web/eslint.config.js` (current import rules).

## How to read "feature"

There is no `features/` folder today. The de facto feature units are the folders under `apps/web/src/components/`:
`auth`, `chat`, `common` (shared), `dashboard` (analytics), `home`, `landing`, `layout` (shell), `seo`, `settings`, `ui` (design system), `video` (library, viewer, course detail, QA). Hooks and `application/` workflows are flat and are named by feature (`useChat*`, `chat-*.ts`, `course-*.ts`).

Counts at the time of writing: `path=` in `App.tsx` = 16 lines (the `appPageRoutes` array entries use `path:` and are counted separately); `pages/*.tsx` = 46 files, of which 28 are not stories or tests.

In the "Hooks / application" column, hooks and workflows imported by a component below the page are listed too. Application workflows reached only through `lib/` or through hooks that were not traced are omitted rather than guessed.

## Screen table

"Shared" = the same feature code is rendered by more than one screen.

| URL | Page file | Layout | Features used (components) | Hooks / application | Use case (use-case-diagram.md) | Shared with other screens |
|---|---|---|---|---|---|---|
| `/` | `HomePage.tsx` -> `LandingPage.tsx` (signed out, SaaS) or lazy `HomeDashboard.tsx` (signed in); on-prem signed out redirects to `/login` | AppRoute | `landing`, `seo`; `home` (`HomeDashboardLayout`, `GettingStartedGuide`) | `useHomePageData`, `useVideoStats`; `application/getting-started`, `course-access` (via `useHomePageData`) | Try before signing up; entry point | `home` and `landing` are used only here; `lib/guideCatalog` also used by guide pages |
| `/videos` | `VideoLibraryPage.tsx` | AppRoute | `video` (list, toolbar, sort, upload modal, `TagManagementModal`), `auth/ErrorMessage`, `auth/AuthUnavailableNotice` | `useVideos`, `useTags`, `useVideoStats`, `useAuth`; in components `useVideoUpload`, `useRenameTag`; `application/video-upload`, `tag-catalog` | Prepare learning materials; Organize materials | `video/TagManagementModal` is also used by course-detail `PickFromLibraryDialog` |
| `/videos/:id` | `VideoDetailPage.tsx` -> `video/detail/VideoDetailView` | AppRoute (viewer) | `video/detail` (transcript, edit dialog, YouTube recovery), `ViewerHeader`, `ViewerActionsMenu`, `common/DetailLoading`, `auth/ErrorMessage` | `useVideos`, `useTags`, `useVideoEditing`, `useMobileTab`, `useViewerViewport`; `application/video-editing` | Prepare learning materials | `ViewerHeader` shared with course detail and share; `ViewerActionsMenu` shared with course detail; `lib/video/embed` shared with course detail and share |
| `/videos/courses` | `VideoCoursesPage.tsx` | AppRoute | `video` (`VideoCourseCreateModal`, `VideoCourseRowView`, `CourseIcons`), `auth/ErrorMessage` | `useVideoCourses`, `useVideoCoursesPageData`; `application/course-editing` | Organize materials | `video/CourseIcons` is also imported by `chat/ChatAssistantBubbleView` |
| `/videos/courses/:id` | `VideoCourseDetailPage.tsx` -> `video/course-detail/VideoCourseDetailView` | AppRoute (viewer) | `video/course-detail` (dialogs, list), **`chat`** (`ChatPanel`, `ChatPanelLoading`), **`video/CourseLearningDetails`** (with `video/qa`), **`dashboard`** (`DashboardDialog`), viewer parts (`ViewerHeader`, `ViewerActionsMenu`, `ViewerPanels`, `ViewerPlayerFrame`, `ViewerPlayerLoading`, `CoursePlayerPanelView`), `auth/ErrorMessage` | `useVideoCourseDetailData`, `useCourseVideoSelection`, `useShareLink`, `useVideoPlayback`, `useMobileTab`, `useCourseViewerLayout`, `useCourseParticipants`, `useTags`; via `ChatPanel` `useChat*`; via `DashboardDialog` `useChatAnalytics`; via `CourseQaPanel` `useCourseQa`; `application/course-access`, `course-editing`, `course-invitations`, `qa-access`, `chat-send`, `chat-stream`, `chat-feedback` | Explore content (chat); Work with others (share link, invitations); Review answer quality (history, feedback, analytics) | **`chat`, `CourseLearningDetails`/`qa`, and viewer parts are shared with `/share/:token` and `/try`** |
| `/share/:token` | `SharePage.tsx` (default export; also exports `SharedCourseView`) | RouteContent (own header) | **`chat`** (`ChatPanel`, `ChatPanelFrame`), `video` viewer parts (`ViewerHeader`, `ViewerPanels`, `ViewerPlayerFrame`, `ViewerPlayerLoading`, `SharedVideoItemView`), `video/CourseLearningDetails`, `common/StatusBadge` | `useSharePageData`, `useVideoPlayback`, `useMobileTab`, `useViewerViewport`; `useChat*` via `ChatPanel` | Work with others; Explore content | chat and viewer parts shared with course detail |
| `/try` (not on-prem) | `TryPage.tsx` (renders `SharedCourseView` imported from `pages/SharePage.tsx`; also exports `TrialIntroduction`) | RouteContent | same as `/share/:token`; `ui/button`; `lib/landingAnalytics` | same as share | Try before signing up | page-to-page import `TryPage -> SharePage` (see decision 3) |
| `/course-invitations/:token` | `CourseInvitationPage.tsx` | AuthRoute | `video/course-detail/CourseSharingNotice`, `auth/ErrorMessage`, `layout/AuthPageIntro`, `common` | `lib/trpc`, `lib/authSession`, `lib/cacheInvalidation` | Work with others | `CourseSharingNotice` also used by `ShareLinkDialog` and `CourseParticipantsDialog` |
| `/settings` | `SettingsPage.tsx` | AppRoute | `auth` (`AccountSettingsSection`, `IntegrationApiKeysSection`, `ConnectedAppsSection`, `AuthUnavailableNotice`, `ErrorMessage`), `layout/AppPageHeader`, `common`, `ui` | `useAuth`, `lib/trpc`; `application/account-editing` (via the auth sections) | Connect external tools; account management | `settings/MoodleConnectionSection` is reached only through `auth/ConnectedAppsSection`, and imports `auth/ConnectedAppCard` back (cycle) |
| `/pricing` (not on-prem) | `PricingPage.tsx` | AppRoute | `layout/AppPageHeader`, `common`, `ui` | `application/plan-purchase`, `lib/trpc`, `lib/authSession` | Manage usage | none |
| `/admin` | `AdminPage.tsx` | AppRoute | `auth/ErrorMessage`, `auth/FormField`, `auth/AuthUnavailableNotice`, `layout/AppPageHeader`, `common`, `ui` | `useAuth`, `useAdminUsers`; `application/admin-user-editing` | Manage usage (users, quotas, reindexing) | none |
| `/guides`, `/guides/:slug` (not on-prem) | `GuideIndexPage.tsx`, `GuidePage.tsx` (imports `NotFoundPage`) | AppRoute | `seo/StructuredData`, `layout/AppPageHeader`, `ui` | `lib/guideCatalog`, `lib/seo`, `lib/structuredData` | public articles | `lib/guideCatalog` also used by `LandingPage` |
| `/terms`, `/privacy`, `/refund`, `/legal` (not on-prem) | `LegalPage.tsx` | AppRoute | `layout/AppPageHeader`, `ui` | none | policy pages | none |
| `/login` | `LoginPage.tsx` (SaaS) / `OnpremLoginPage.tsx` (on-prem) | AuthRoute | `auth` (`FormField`, `ErrorMessage`; SaaS page also `GoogleSignInButton`, `AuthFormFooter`), `layout/AuthPageIntro` | `useAuthForm`, `lib/oauthResume`, `lib/authRedirect` | sign in | `ErrorMessage` shared with signup-complete, reset and admin; `FormField` shared with on-prem login, reset and admin |
| `/signup` (not on-prem) | `SignupPage.tsx` (renders `LoginPage` with `signup`) | AuthRoute | via `LoginPage` | `lib/landingAnalytics` | sign up | page-to-page import `SignupPage -> LoginPage` |
| `/signup/complete`, `/signup/verified` (not on-prem) | `SignupCompletePage.tsx` | AuthRoute | `auth/ErrorMessage`, `layout/AuthPageIntro` | `lib/oauthResume`, `lib/authRedirect`, `lib/authSession`, `lib/landingAnalytics` | sign up | none |
| `/reset-password` (on-prem only) | `ResetPasswordPage.tsx` | AuthRoute | `auth/FormField`, `auth/ErrorMessage`, `layout/AuthPageIntro` | `lib/api`, `lib/authConfig` | account recovery | none |
| `/change-email` (not on-prem) | `EmailChangeConfirmPage.tsx` | AuthRoute | `common`, `layout/AuthPageIntro` | `lib/api` | account management | none |
| `/consent` | `ConsentPage.tsx` | AuthRoute | `auth/ErrorMessage`, `layout/AuthPageIntro` | `lib/auth-client` | Connect external tools (OAuth) | none |
| `/teaching/connect` | `TeachingConnectPage.tsx` | AuthRoute | `common`, `ui`, `layout/AuthPageIntro` | `lib/teachingApi`, `lib/authSession` | Connect external tools (LMS) | none |
| `/moodle/connect`, `/moodle/manage` | `MoodleConnectPage.tsx`, `MoodleManagementPage.tsx` | AuthRoute | `common`, `ui`, `layout/AuthPageIntro` | `lib/moodleConnect`, `lib/teachingApi`, `lib/auth-client` | Connect external tools (LMS) | Moodle connection UI also exists in `settings/MoodleConnectionSection` |
| `*` and unknown locale | `NotFoundPage.tsx` | none | none | `lib/pageCopy` | none | imported by `GuidePage` |

Non-route files in `pages/`: `*.stories.tsx`, `*.test.tsx`, `UnavailablePage.tsx` (build-time replacement for SaaS-only pages in the on-prem image, referenced from `deployment-aliases.ts`), `HomeDashboard.tsx` (rendered by `HomePage`), and shared exports (`SharedCourseView`, `TrialIntroduction`). Routes appear under both `/` and `/:locale` in `App.tsx`; the table lists the un-prefixed form.

## Multi-screen sharing (the facts the boundary rules must accommodate)

1. **chat** is rendered by three screens: `/videos/courses/:id` (via `VideoCourseDetailView`), `/share/:token`, and `/try` (via `SharedCourseView`). `useChat*` is imported only by `components/chat/*`, `components/dashboard/DashboardDialog.tsx` (`useChatAnalytics`), and the chat hooks themselves; `application/chat-stream.ts` is reached through `lib/chatStreamController`, which only `hooks/useChatMessages.ts` imports. `video` reaches chat only through `VideoCourseDetailView` importing `ChatPanel` and `ChatPanelLoading`.
2. **video viewer parts**: `ViewerHeader` is used by video detail, course detail, share/try and `common/DetailLoading`; `ViewerPanels`, `ViewerPlayerFrame`, `ViewerPlayerLoading` and `CourseLearningDetails` by course detail and share/try; `ViewerActionsMenu` by video detail and course detail only.
3. **dashboard (analytics)** is reached only from course detail (`DashboardDialog`), but depends on `useChatAnalytics` and `application/chat-feedback`.
4. **auth form primitives** (`ErrorMessage`, `FormField`) are used outside auth: `ErrorMessage` is imported in 23 lines (9 files in `components/video`, 1 in `components/chat`, 3 in `components/auth`, 10 in `pages`); `FormField` only by 4 pages (login, on-prem login, admin, reset password); `video/VideoUploadModal` and `video/VideoUploadFormFields` do not import it (`VideoUploadFormFields` is a separate video component that only shares the name suffix), so `video -> auth` is `ErrorMessage` only. Counts exclude stories and tests. `settings` imports neither; they behave as shared UI, not as the auth feature.
5. **page-to-page imports**: `TryPage -> SharePage`, `SignupPage -> LoginPage`, `HomePage -> LandingPage`, `HomeDashboard -> LandingPage`, `GuidePage -> NotFoundPage`.
6. **`common` is not a leaf**: `common/DetailLoading` imports `video/ViewerHeader`, `layout/layoutTokens` and `useViewerViewport`, and is used only by `VideoDetailView`.

Current cross-area imports under `components/` (excluding stories and tests), counted as importing files: `auth -> settings` 1, `chat -> auth` 1 (`ChatHistoryView` imports `ErrorMessage`), `chat -> video` 1 (`ChatAssistantBubbleView` imports `video/CourseIcons`), `settings -> auth` 1, `video -> auth` 9, `video -> chat` 1, `video -> dashboard` 1, `video -> layout` 5 (`layoutTokens`, `BrandLogo`), `home -> layout` 1 (`AppPageHeader`), `common -> video` 1, `common -> layout` 1. Imports of `common` are also frequent (from auth 7 files, chat 5, video 19, and a few from home, dashboard and settings) and are not listed individually. `landing`, `seo` and `dashboard` (other than `common`) import no other feature area. The counts were taken with grep on import lines in `apps/web/src/components`, including relative `../area/` imports.

## Proposed cross-feature import allowlist (derived from the table)

**This is a proposal. It is not enforced by ESLint or any other check, and nothing in the repository depends on it yet.** Today's boundary rules in `apps/web/eslint.config.js` are limited to: layout shells must not be imported outside `App.tsx`/layout, `hooks`/`lib` must not import `components`, and `application/**` may import only `@videoq/domain/` and relative files.

| Importer | May import | Basis (table row / fact) |
|---|---|---|
| any area | `ui`, `common`, `lib`, and `layout` pieces that are not shells (`layoutTokens`, `BrandLogo`, `AppPageHeader`, `AuthPageIntro`) | observed in most rows; proposed general rule (TODO(decision): confirm) |
| `video` | `chat`, `dashboard` (only `course-detail/VideoCourseDetailView` today) | course detail hosts chat and analytics (facts 1, 3) |
| `chat` | `video/CourseIcons` | observed (`ChatAssistantBubbleView`); creates a `video <-> chat` cycle, see decision 2 |
| `pages` (share, try) | `chat`, `video` | share/try reuse viewer and chat (facts 1, 2) |
| `settings` | `auth/ConnectedAppCard` | observed (`MoodleConnectionSection`) |
| `auth` | `settings` | observed only (status quo, no design rationale); `ConnectedAppsSection` embeds `MoodleConnectionSection`, forming an `auth <-> settings` cycle |
| `chat`, `video` | `auth/ErrorMessage` only | observed; see decision 1 |
| `common` | `video/ViewerHeader` (via `DetailLoading`) | observed only; see decision 6 |
| `home`, `landing`, `dashboard` | none beyond shared primitives | observed |

## Decisions that need a person (placeholders)

- **TODO(decision) 1: shared primitives.** `auth/ErrorMessage` and `auth/FormField` are used far beyond auth. Options: (a) move to `common`/`ui` and forbid `video -> auth`; (b) allow `* -> auth/ErrorMessage|FormField` as an explicit exception; (c) leave as is. Decision-maker: TODO (not named here).
- **TODO(decision) 2: chat as a shared feature.** Options: (a) declare `chat` a shared feature that `video` and `pages` may import, as proposed above; (b) route chat through a prop/slot boundary so `video` does not import `chat` directly. Also whether `chat -> video/CourseIcons` is allowed or the icon moves elsewhere.
- **TODO(decision) 3: page-to-page imports.** Options: (a) extract `SharedCourseView` out of `SharePage.tsx` (and similar) so `TryPage` stops importing a page; (b) allow page-to-page import for the listed pairs.
- **TODO(decision) 4: viewer parts location.** Keep under `components/video` (shared by video detail, course detail, share) or promote to a shared `viewer` area.
- **TODO(decision) 5: enforcement.** Whether to turn the allowlist into an ESLint `no-restricted-imports` rule, with what initial exceptions, and whether it starts as a warning (that is itself only a proposal). Approver: TODO.
- **TODO(decision) 6: `common` dependencies.** Whether `common/DetailLoading` should move into `video` so `common` stays a leaf.
- **TODO(verify)**: the "Use case" column wording is inferred from file imports and `use-case-diagram.md`; a product owner should confirm.

## Unmet acceptance criteria

- Criterion 2 (an allowlist grounded in this table) is only partly met: the allowlist above is a proposal, rows marked "observed" record the status quo, and nothing is enforced.
- Rows for auth-flow pages list only direct imports; indirect usage was not traced (for example what `LoginPage` pulls in for `/signup`).
- Application workflows used only through `lib/` (for example upload and compression workflows) are not mapped to screens.

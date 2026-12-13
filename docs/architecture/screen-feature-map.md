---
title: Screen, use case, and feature map
description: Which page file, component area, hooks, and application workflows each screen uses, and which areas are shared across screens. Evidence for feature-folder boundary rules.
---

# Screen, use case, and feature map

Status: draft for human review (issue #2032). Every row was derived from the code on `main` at commit `fc0d2500e` (re-verified after rebasing onto it); items marked **TODO(decision)** need a person and are intentionally left open.

Sources: `apps/web/src/App.tsx` (routes, `isOnprem` switches), `apps/web/src/pages/*.tsx`, `apps/web/src/components/*`, `apps/web/src/hooks/*`, `apps/web/src/application/*`, `docs/requirements/screen-transition-diagram.md` (URLs), `docs/requirements/use-case-diagram.md` (goals), `apps/web/eslint.config.js` (current import rules).

## How to read "feature"

There is no `features/` folder today. The de facto feature units are the folders under `apps/web/src/components/`:
`auth`, `chat`, `common` (shared), `dashboard` (analytics), `home`, `landing`, `layout` (shell), `seo`, `ui` (design system), `video` (library, viewer, course detail, QA). Hooks and `application/` workflows are flat and are named by feature (`useChat*`, `chat-*.ts`, `course-*.ts`).

Counts at the time of writing: `path=` in `App.tsx` = 16 lines (the `appPageRoutes` array entries use `path:` and are counted separately); `pages/*.tsx` = 46 files, of which 28 are not stories or tests.

In the "Hooks / application" column, hooks and workflows imported by a component below the page are listed too. Application workflows reached only through `lib/` or through hooks that were not traced are omitted rather than guessed.

## Screen table

"Shared" = the same feature code is rendered by more than one screen.

| URL | Page file | Layout | Features used (components) | Hooks / application | Use case (use-case-diagram.md) | Shared with other screens |
|---|---|---|---|---|---|---|
| `/` | `HomePage.tsx` -> `LandingPage.tsx` (signed out, SaaS) or lazy `HomeDashboard.tsx` (signed in); on-prem signed out redirects to `/login` | AppRoute | `landing`, `seo`; `home` (`HomeDashboardLayout`, `GettingStartedGuide`) | `useHomePageData`, `useVideoStats`; `application/getting-started`, `course-access` (via `useHomePageData`) | Try before signing up; entry point | `home` and `landing` are used only here; `lib/guideCatalog` also used by guide pages |
| `/videos` | `VideoLibraryPage.tsx` | AppRoute | `video` (list, toolbar, sort, upload modal, `TagManagementModal`), `common/ErrorMessage`, `common/AuthUnavailableNotice` | `useVideos`, `useTags`, `useVideoStats`, `useAuth`; in components `useVideoUpload`, `useRenameTag`; `application/video-upload`, `tag-catalog` | Prepare learning materials; Organize materials | `video/TagManagementModal` is also used by course-detail `PickFromLibraryDialog` |
| `/videos/:id` | `VideoDetailPage.tsx` -> `video/detail/VideoDetailView` | AppRoute (viewer) | `video/detail` (transcript, edit dialog, YouTube recovery), `ViewerHeader`, `ViewerActionsMenu`, `video/detail/DetailLoading`, `common/ErrorMessage` | `useVideos`, `useTags`, `useVideoEditing`, `useMobileTab`, `useViewerViewport`; `application/video-editing` | Prepare learning materials | `ViewerHeader` shared with course detail and share; `ViewerActionsMenu` shared with course detail; `lib/video/embed` shared with course detail and share |
| `/videos/courses` | `VideoCoursesPage.tsx` | AppRoute | `video` (`VideoCourseCreateModal`, `VideoCourseRowView`, `CourseIcons`), `common/ErrorMessage` | `useVideoCourses`, `useVideoCoursesPageData`; `application/course-editing` | Organize materials | `common/CourseIcons` is also imported by `chat/ChatAssistantBubbleView` |
| `/videos/courses/:id` | `VideoCourseDetailPage.tsx` -> `video/course-detail/VideoCourseDetailView` | AppRoute (viewer) | `video/course-detail` (dialogs, list), **`chat`** (`ChatPanel`, `ChatPanelLoading`), **`video/CourseLearningDetails`** (with `video/qa`), **`dashboard`** (`DashboardDialog`), viewer parts (`ViewerHeader`, `ViewerActionsMenu`, `ViewerPanels`, `ViewerPlayerFrame`, `ViewerPlayerLoading`, `CoursePlayerPanelView`), `common/ErrorMessage` | `useVideoCourseDetailData`, `useCourseVideoSelection`, `useShareLink`, `useVideoPlayback`, `useMobileTab`, `useCourseViewerLayout`, `useCourseParticipants`, `useTags`; via `ChatPanel` `useChat*`; via `DashboardDialog` `useChatAnalytics`; via `CourseQaPanel` `useCourseQa`; `application/course-access`, `course-editing`, `course-invitations`, `qa-access`, `chat-send`, `chat-stream`, `chat-feedback` | Explore content (chat); Work with others (share link, invitations); Review answer quality (history, feedback, analytics) | **`chat`, `CourseLearningDetails`/`qa`, and viewer parts are shared with `/share/:token` and `/try`** |
| `/share/:token` | `SharePage.tsx` (renders `video/SharedCourseView`) | RouteContent (own header) | **`chat`** (`ChatPanel`, `ChatPanelFrame`), `video` viewer parts (`ViewerHeader`, `ViewerPanels`, `ViewerPlayerFrame`, `ViewerPlayerLoading`, `SharedVideoItemView`), `video/CourseLearningDetails`, `common/StatusBadge` | `useSharePageData`, `useVideoPlayback`, `useMobileTab`, `useViewerViewport`; `useChat*` via `ChatPanel` | Work with others; Explore content | chat and viewer parts shared with course detail |
| `/try` (not on-prem) | `TryPage.tsx` (renders `video/SharedCourseView`; also exports `TrialIntroduction`) | RouteContent | same as `/share/:token`; `ui/button`; `lib/landingAnalytics` | same as share | Try before signing up | `video/SharedCourseView` shared with `/share/:token`; no page-to-page import |
| `/course-invitations/:token` | `CourseInvitationPage.tsx` | AuthRoute | `video/course-detail/CourseSharingNotice`, `common/ErrorMessage`, `layout/AuthPageIntro`, `common` | `lib/trpc`, `lib/authSession`, `lib/cacheInvalidation` | Work with others | `CourseSharingNotice` also used by `ShareLinkDialog` and `CourseParticipantsDialog` |
| `/settings` | `SettingsPage.tsx` | AppRoute | `auth` (`AccountSettingsSection`, `IntegrationApiKeysSection`, `ConnectedAppsSection`), `common` (`AuthUnavailableNotice`, `ErrorMessage`, and others), `layout/AppPageHeader`, `ui` | `useAuth`, `lib/trpc`; `application/account-editing` (via the auth sections) | Connect external tools; account management | `auth/MoodleConnectionSection` is reached only through `auth/ConnectedAppsSection`; both import `auth/ConnectedAppCard` (all inside `auth`) |
| `/pricing` (not on-prem) | `PricingPage.tsx` | AppRoute | `layout/AppPageHeader`, `common`, `ui` | `application/plan-purchase`, `lib/trpc`, `lib/authSession` | Manage usage | none |
| `/admin` | `AdminPage.tsx` | AppRoute | `common/ErrorMessage`, `auth/FormField`, `common/AuthUnavailableNotice`, `layout/AppPageHeader`, `common`, `ui` | `useAuth`, `useAdminUsers`; `application/admin-user-editing` | Manage usage (users, quotas, reindexing) | none |
| `/guides`, `/guides/:slug` (not on-prem) | `GuideIndexPage.tsx`, `GuidePage.tsx` (imports `NotFoundPage`) | AppRoute | `seo/StructuredData`, `layout/AppPageHeader`, `ui` | `lib/guideCatalog`, `lib/seo`, `lib/structuredData` | public articles | `lib/guideCatalog` also used by `LandingPage` |
| `/terms`, `/privacy`, `/refund`, `/legal` (not on-prem) | `LegalPage.tsx` | AppRoute | `layout/AppPageHeader`, `ui` | none | policy pages | none |
| `/login` | `LoginPage.tsx` (SaaS) / `OnpremLoginPage.tsx` (on-prem) | AuthRoute | `auth/FormField`, `common/ErrorMessage`; `layout/AuthPageIntro` (both pages); SaaS page also `auth/GoogleSignInButton`, `auth/AuthFormFooter` | `useAuthForm`, `lib/oauthResume`, `lib/authRedirect` | sign in | `ErrorMessage` shared with signup-complete, reset and admin; `FormField` shared with on-prem login, reset and admin |
| `/signup` (not on-prem) | `SignupPage.tsx` (renders `LoginPage` with `signup`) | AuthRoute | via `LoginPage` | `lib/landingAnalytics` | sign up | page-to-page import `SignupPage -> LoginPage` |
| `/signup/complete`, `/signup/verified` (not on-prem) | `SignupCompletePage.tsx` | AuthRoute | `common/ErrorMessage`, `layout/AuthPageIntro` | `lib/oauthResume`, `lib/authRedirect`, `lib/authSession`, `lib/landingAnalytics` | sign up | none |
| `/reset-password` (on-prem only) | `ResetPasswordPage.tsx` | AuthRoute | `auth/FormField`, `common/ErrorMessage`, `layout/AuthPageIntro` | `lib/api`, `lib/authConfig` | account recovery | none |
| `/change-email` (not on-prem) | `EmailChangeConfirmPage.tsx` | AuthRoute | `common`, `layout/AuthPageIntro` | `lib/api` | account management | none |
| `/consent` | `ConsentPage.tsx` | AuthRoute | `common/ErrorMessage`, `layout/AuthPageIntro` | `lib/auth-client` | Connect external tools (OAuth) | none |
| `/teaching/connect` | `TeachingConnectPage.tsx` | AuthRoute | `common`, `ui`, `layout/AuthPageIntro` | `lib/teachingApi`, `lib/authSession` | Connect external tools (LMS) | none |
| `/moodle/connect`, `/moodle/manage` | `MoodleConnectPage.tsx`, `MoodleManagementPage.tsx` | AuthRoute | `common`, `ui`, `layout/AuthPageIntro` | `lib/moodleConnect`, `lib/teachingApi`, `lib/auth-client` | Connect external tools (LMS) | Moodle connection UI also exists in `auth/MoodleConnectionSection` (settings screen) |
| `*` and unknown locale | `NotFoundPage.tsx` | none | none | `lib/pageCopy` | none | imported by `GuidePage` |

Non-route files in `pages/`: `*.stories.tsx`, `*.test.tsx`, `UnavailablePage.tsx` (build-time replacement for SaaS-only pages in the on-prem image, referenced from `deployment-aliases.ts`), `HomeDashboard.tsx` (rendered by `HomePage`), and the shared export `TrialIntroduction`. Routes appear under both `/` and `/:locale` in `App.tsx`; the table lists the un-prefixed form.

## Multi-screen sharing (the facts the boundary rules must accommodate)

1. **chat** is rendered by three screens: `/videos/courses/:id` (via `VideoCourseDetailView`), `/share/:token`, and `/try` (both via `SharedCourseView`). `useChat*` is imported only by `components/chat/*`, `components/dashboard/DashboardDialog.tsx` (`useChatAnalytics`), and the chat hooks themselves; `application/chat-stream.ts` is reached through `lib/chatStreamController`, which only `hooks/useChatMessages.ts` imports. `video` reaches chat only through `VideoCourseDetailView` and `SharedCourseView`, each importing `ChatPanel` and `ChatPanelFrame`'s `ChatPanelLoading` (the two reviewed exceptions in `apps/web/eslint.config.js`).
2. **video viewer parts**: `ViewerHeader` is used by video detail, course detail, share/try and `video/detail/DetailLoading`; `ViewerPanels`, `ViewerPlayerFrame`, `ViewerPlayerLoading` and `CourseLearningDetails` by course detail and share/try; `ViewerActionsMenu` by video detail and course detail only.
3. **dashboard (analytics)** is reached only from course detail (`DashboardDialog`), but depends on `useChatAnalytics` and `application/chat-feedback`.
4. **shared form primitives**: `ErrorMessage` lives in `components/common` (not `auth`) and is imported in 23 files (9 in `components/video`, 1 in `components/chat`, 3 in `components/auth`, 10 in `pages`). `FormField` lives in `components/auth` and is imported only by 4 pages (`LoginPage`, `OnpremLoginPage`, `ResetPasswordPage`, `AdminPage`); `video/VideoUploadModal` and `video/VideoUploadFormFields` do not import it (`VideoUploadFormFields` is a separate video component that only shares the name suffix). `video` imports nothing from `components/auth`. Counts exclude stories and tests.
5. **page-to-page imports** (the only reviewed exceptions in `apps/web/eslint.config.js`): `SignupPage -> LoginPage`, `HomePage -> LandingPage`, `HomeDashboard -> LandingPage`, `GuidePage -> NotFoundPage`. `TryPage` and `SharePage` both import `components/video/SharedCourseView` instead of each other.
6. **`common` is a leaf**: `common/*` does not import feature folders (enforced by lint). `DetailLoading` now lives in `video/detail`, imports `video/ViewerHeader`, `layout/layoutTokens` and `useViewerViewport`, and is used only by `VideoDetailView`.

Current cross-area imports under `components/` (excluding stories and tests), counted as importing files: `video -> chat` 2 (`VideoCourseDetailView`, `SharedCourseView`), `video -> dashboard` 1 (`VideoCourseDetailView`), `video -> layout` 7 (`layoutTokens`, `BrandLogo`), `home -> layout` 1 (`AppPageHeader`). There are no `auth`, `chat` or `settings` imports of another feature, no `video -> auth`, and no `common -> feature` imports. Imports of `common` are frequent (from auth 7 files, chat 6, video 21, home 2, layout 2, dashboard 1) and are not listed individually. `landing` and `seo` import no other feature area. The counts were taken with grep on import lines in `apps/web/src/components`, including `@/components/` and relative `../area/` imports.

## Cross-feature import rules (current state)

`apps/web/eslint.config.js` now enforces feature isolation: the folders `auth`, `chat`, `dashboard`, `home`, `landing`, `seo` and `video` must not import each other, and `common` must not import any of them. Pages must not import other pages. This table records what the rule allows and how it relates to the screens above; it adds no new rule.

| Importer | May import | Basis (table row / fact) |
|---|---|---|
| any area | `ui`, `common`, `lib`, and `layout` pieces that are not shells (`layoutTokens`, `BrandLogo`, `AppPageHeader`, `AuthPageIntro`) | observed in most rows |
| `video/course-detail/VideoCourseDetailView.tsx` | `chat`, `dashboard` | reviewed lint exception: course detail composes chat and analytics (facts 1, 3) |
| `video/SharedCourseView.tsx` | `chat` | reviewed lint exception: shared by `SharePage` and `TryPage` (fact 1) |
| `pages` | any component folder | pages compose features; only `HomePage`, `HomeDashboard`, `SignupPage` and `GuidePage` may import another page (fact 5) |
| `chat`, `video`, `auth` | `common/ErrorMessage` (and other `common` parts) | shared primitives already moved to `common` (fact 4) |
| `home`, `landing`, `dashboard` | none beyond `common`, and `layout` for `home` | observed |

## Decisions that need a person (placeholders)

- **TODO(decision) 1: `FormField` location.** `ErrorMessage` and `CourseIcons` already moved to `common`. `auth/FormField` is still in `auth` and is used only by 4 pages; decide whether it stays in `auth` or moves to `common`. Decision-maker: TODO (not named here).
- **TODO(decision) 2: chat as a shared feature.** The two `video -> chat` imports are lint exceptions. Options: keep them as reviewed exceptions, or route chat through a prop/slot boundary so `video` does not import `chat`.
- **TODO(decision) 3: viewer parts location.** Keep under `components/video` (shared by video detail, course detail, share) or promote to a shared `viewer` area.
- **TODO(decision) 4: lint exceptions review.** Whether the existing exceptions in `apps/web/eslint.config.js` (two `video` files, four page-to-page imports) stay. Approver: TODO.
- **TODO(verify)**: the "Use case" column wording is inferred from file imports and `use-case-diagram.md`; a product owner should confirm.

## Unmet acceptance criteria

- Criterion 2 (an allowlist grounded in this table) is only partly met: the rules table above records what `apps/web/eslint.config.js` enforces today and the observed status quo; it proposes no new rule, and the open decisions are unresolved.
- Rows for auth-flow pages list only direct imports; indirect usage was not traced (for example what `LoginPage` pulls in for `/signup`).
- Application workflows used only through `lib/` (for example upload and compression workflows) are not mapped to screens.

import ael
import ael.impl
import ael.ref

# Draft scope: apps/web only (ownership-first; forbids come from the intent stated in
# apps/web/eslint.config.js comments, not from observed import edges).

ael.Component("web") {
    title = "Web frontend (apps/web)"
    statement = "React SPA, its Cloudflare worker, and the build/test tooling for the VideoQ web app."
}

# ---- Entry and shell ----------------------------------------------------------------

ael.Component("web_entry") {
    parent = ref.component("web")
    title = "App entry and routing"
    statement = "Bootstraps the app and public document, and mounts parent route layouts in App.tsx so pages render content only."
}

ael.Component("web_pages") {
    parent = ref.component("web")
    title = "Route pages"
    statement = "Route entry points that render content inside layouts owned by App.tsx."
}

ael.Component("web_layout") {
    parent = ref.component("web")
    title = "Layout shells"
    statement = "Navigation, footers, and page shells attached to parent routes so loading and errors cannot remove navigation."
}

# ---- Components ---------------------------------------------------------------------

ael.Component("web_ui") {
    parent = ref.component("web")
    title = "UI primitives"
    statement = "Presentational design-system primitives (Storybook UI/*) that receive data and callbacks as props."
}

ael.Component("web_common") {
    parent = ref.component("web")
    title = "Shared components"
    statement = "Presentational parts shared across feature folders; the place to move code that two features both need."
    forbids = [
        ael.Forbid(ref.component("web_feature_auth")) { per = [ref.decision("feature_folders_isolated")] },
        ael.Forbid(ref.component("web_feature_chat")) { per = [ref.decision("feature_folders_isolated")] },
        ael.Forbid(ref.component("web_feature_dashboard")) { per = [ref.decision("feature_folders_isolated")] },
        ael.Forbid(ref.component("web_feature_home")) { per = [ref.decision("feature_folders_isolated")] },
        ael.Forbid(ref.component("web_feature_landing")) { per = [ref.decision("feature_folders_isolated")] },
        ael.Forbid(ref.component("web_feature_seo")) { per = [ref.decision("feature_folders_isolated")] },
        ael.Forbid(ref.component("web_feature_video")) { per = [ref.decision("feature_folders_isolated")] },
    ]
}

ael.Component("web_feature_auth") {
    parent = ref.component("web")
    title = "Auth feature components"
    statement = "Sign-in and sign-up UI parts."
}

ael.Component("web_feature_chat") {
    parent = ref.component("web")
    title = "Chat feature components"
    statement = "Chat panel and message UI parts."
}

ael.Component("web_feature_dashboard") {
    parent = ref.component("web")
    title = "Dashboard feature components"
    statement = "Analytics and dashboard UI parts."
}

ael.Component("web_feature_home") {
    parent = ref.component("web")
    title = "Home feature components"
    statement = "Signed-in home screen UI parts."
}

ael.Component("web_feature_landing") {
    parent = ref.component("web")
    title = "Landing feature components"
    statement = "Signed-out landing page UI parts."
}

ael.Component("web_feature_seo") {
    parent = ref.component("web")
    title = "SEO feature components"
    statement = "SEO and structured-data UI parts."
}

ael.Component("web_feature_video") {
    parent = ref.component("web")
    title = "Video feature components"
    statement = "Video library, detail, course, upload, tag, and Q&A UI parts."
}

# ---- Logic below the UI -------------------------------------------------------------

ael.Component("web_hooks") {
    parent = ref.component("web")
    title = "Data hooks"
    statement = "Fetch data and orchestrate application logic for components; the only runtime consumers of the communication layer from the UI side."
    forbids = [
        ael.Forbid(ref.component("web_pages")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_layout")) { per = [ref.decision("layouts_belong_to_routes")] },
        ael.Forbid(ref.component("web_ui")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_common")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_auth")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_chat")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_dashboard")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_home")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_landing")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_seo")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_video")) { per = [ref.decision("data_flows_up_through_hooks")] },
    ]
}

ael.Component("web_application") {
    parent = ref.component("web")
    title = "Application logic"
    statement = "Framework-free use-case logic for uploads, chat, courses, editing, and landing events."
}

ael.Component("web_lib") {
    parent = ref.component("web")
    title = "Client libraries"
    statement = "API/tRPC/auth clients, query cache, routing helpers, SEO and transcript utilities."
    forbids = [
        ael.Forbid(ref.component("web_layout")) { per = [ref.decision("layouts_belong_to_routes")] },
        ael.Forbid(ref.component("web_ui")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_common")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_auth")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_chat")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_dashboard")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_home")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_landing")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_seo")) { per = [ref.decision("data_flows_up_through_hooks")] },
        ael.Forbid(ref.component("web_feature_video")) { per = [ref.decision("data_flows_up_through_hooks")] },
    ]
}

ael.Component("web_content") {
    parent = ref.component("web")
    title = "Static content and i18n"
    statement = "Guide content, locale JSON, and i18n configuration."
}

ael.Component("web_styles") {
    parent = ref.component("web")
    title = "Styles"
    statement = "Global CSS and landing styles."
}

# ---- Edge worker and tooling --------------------------------------------------------

ael.Component("web_storybook_support") {
    parent = ref.component("web")
    title = "Storybook support"
    statement = "Storybook-only API mocks. Exempt from the hooks/lib layering rule in ESLint because they are not shipped code."
}

ael.Component("web_worker") {
    parent = ref.component("web")
    title = "Cloudflare worker"
    statement = "Edge worker serving landing events and media beside the SPA."
}

ael.Component("web_tooling") {
    parent = ref.component("web")
    title = "Build, test, and audit tooling"
    statement = "Scripts, e2e tests, security headers, CSP and performance audits, and config files for apps/web."
}

# ---- Forbidden dependencies (from stated intent) ------------------------------------

ael.Decision("layouts_belong_to_routes") {
    title = "Layouts belong to parent routes in App.tsx"
    statement = "Pages and feature components never import the layout shells (AppNav, AppFooter, AppPageShell, AuthLayout, AuthPageFooter, AppRouteLayout, RouteContent); App.tsx attaches layouts to parent routes. Small layout helpers such as AppPageHeader, AuthPageIntro and layoutTokens may be imported, so this is not a component-level forbid."
    rationale = "Content-only pages mean a loading or error state in a page cannot remove navigation. Stated in apps/web/eslint.config.js (layoutImportPattern)."
    governs = [
        ref.component("web_entry"),
        ref.component("web_pages"),
        ref.component("web_layout"),
    ]
}

ael.Decision("data_flows_up_through_hooks") {
    title = "Hooks and lib sit below components"
    statement = "hooks, application, and lib must not import components; data reaches the UI through hooks."
    rationale = "Stated in apps/web/eslint.config.js: hooks and lib sit below components, and shared logic moves into hooks/lib instead of importing UI."
    governs = [
        ref.component("web_hooks"),
        ref.component("web_application"),
        ref.component("web_lib"),
    ]
}

ael.Decision("feature_folders_isolated") {
    title = "Feature component folders do not import each other"
    statement = "Features under components/ must not import one another, and common/ must not import features; shared parts move to components/common or are composed in a page."
    rationale = "Stated in apps/web/eslint.config.js (featureImportPattern). Reviewed exceptions exist for VideoCourseDetailView (chat, dashboard) and SharedCourseView (chat), so web_feature_video is not forbidden from chat or dashboard here."
    governs = [
        ref.component("web_common"),
        ref.component("web_feature_auth"),
        ref.component("web_feature_chat"),
        ref.component("web_feature_dashboard"),
        ref.component("web_feature_home"),
        ref.component("web_feature_landing"),
        ref.component("web_feature_seo"),
        ref.component("web_feature_video"),
    ]
}

# ---- Ownership ----------------------------------------------------------------------

impl.Bind(ref.component("web_entry")) {
    owns = [
        impl.glob("apps/web/src/App.tsx"),
        impl.glob("apps/web/src/App*.stories.tsx"),
        impl.glob("apps/web/src/AppRoot.tsx"),
        impl.glob("apps/web/src/main.tsx"),
        impl.glob("apps/web/src/entry-*.tsx"),
        impl.glob("apps/web/src/public-document*"),
        impl.glob("apps/web/src/DesignReview.stories.tsx"),
        impl.glob("apps/web/src/LoadingLayout.stories.tsx"),
        impl.glob("apps/web/src/__tests__/**"),
    ]
}
impl.Bind(ref.component("web_pages")) { owns = [impl.glob("apps/web/src/pages/**")] }
impl.Bind(ref.component("web_layout")) { owns = [impl.glob("apps/web/src/components/layout/**")] }
impl.Bind(ref.component("web_ui")) { owns = [impl.glob("apps/web/src/components/ui/**")] }
impl.Bind(ref.component("web_common")) { owns = [impl.glob("apps/web/src/components/common/**")] }
impl.Bind(ref.component("web_feature_auth")) { owns = [impl.glob("apps/web/src/components/auth/**")] }
impl.Bind(ref.component("web_feature_chat")) { owns = [impl.glob("apps/web/src/components/chat/**")] }
impl.Bind(ref.component("web_feature_dashboard")) { owns = [impl.glob("apps/web/src/components/dashboard/**")] }
impl.Bind(ref.component("web_feature_home")) { owns = [impl.glob("apps/web/src/components/home/**")] }
impl.Bind(ref.component("web_feature_landing")) { owns = [impl.glob("apps/web/src/components/landing/**")] }
impl.Bind(ref.component("web_feature_seo")) { owns = [impl.glob("apps/web/src/components/seo/**")] }
impl.Bind(ref.component("web_feature_video")) { owns = [impl.glob("apps/web/src/components/video/**")] }
impl.Bind(ref.component("web_hooks")) { owns = [impl.glob("apps/web/src/hooks/**")] }
impl.Bind(ref.component("web_application")) { owns = [impl.glob("apps/web/src/application/**")] }
impl.Bind(ref.component("web_lib")) {
    owns = [
        impl.glob("apps/web/src/lib/*.ts"),
        impl.glob("apps/web/src/lib/chat/**"),
        impl.glob("apps/web/src/lib/utils/**"),
        impl.glob("apps/web/src/lib/video/**"),
        impl.glob("apps/web/src/lib/transcript/**"),
        impl.glob("apps/web/src/lib/digital-agency/**"),
    ]
}
impl.Bind(ref.component("web_content")) {
    owns = [
        impl.glob("apps/web/src/content/**"),
        impl.glob("apps/web/src/i18n/**"),
    ]
}
impl.Bind(ref.component("web_styles")) {
    owns = [
        impl.glob("apps/web/src/styles/**"),
    ]
}
impl.Bind(ref.component("web_storybook_support")) { owns = [impl.glob("apps/web/src/lib/ApiMocks.stories.tsx")] }
impl.Bind(ref.component("web_worker")) { owns = [impl.glob("apps/web/worker/**")] }
impl.Bind(ref.component("web_tooling")) {
    owns = [
        impl.glob("apps/web/scripts/**"),
        impl.glob("apps/web/e2e/**"),
        impl.glob("apps/web/.storybook/**"),
        impl.glob("apps/web/*.ts"),
        impl.glob("apps/web/*.mjs"),
    ]
}

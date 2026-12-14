import ael
import ael.impl
import ael.ref

# Draft scope: apps/api only (ownership-first). Forbids come from the intent stated in
# apps/api/eslint.config.mjs and apps/api/README.md, not from observed import edges.

ael.Component("api") {
    title = "API (apps/api)"
    statement = "Hono / tRPC API that runs on Cloudflare Workers and, with the same app, on Node.js for on-prem."
}

# ---- Entry and transport ------------------------------------------------------------

ael.Component("api_entry") {
    parent = ref.component("api")
    title = "App assembly and entrypoints"
    statement = "Assembles Hono, tRPC and raw transports, and exposes the fetch / scheduled entrypoint and runtime bindings types."
}

ael.Component("api_trpc") {
    parent = ref.component("api")
    title = "tRPC adapters"
    statement = "Request-scoped context and handlers that connect the packages/trpc router to integrations."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ]
}

ael.Component("api_middleware") {
    parent = ref.component("api")
    title = "HTTP middleware"
    statement = "Auth, CORS, error handling, request IDs, logging and security headers."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ]
}

ael.Component("api_runtime") {
    parent = ref.component("api")
    title = "Runtime hosts"
    statement = "Node.js host, background worker, prototype app, Durable Objects and Cloudflare workflows that run the same app in each environment."
}

# ---- Business layers ----------------------------------------------------------------

ael.Component("api_features") {
    parent = ref.component("api")
    title = "Feature services and routes"
    statement = "Per-feature routes, schemas and use-case services. Services receive dependencies instead of constructing database or provider clients."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ]
}

ael.Component("api_application") {
    parent = ref.component("api")
    title = "Application models"
    statement = "Use-case models, failures and proof types shared by services and persistence ports."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("application_depends_inward")] }
        for c in [
            "api_entry", "api_trpc", "api_middleware", "api_runtime", "api_features",
            "api_integrations", "api_repositories", "api_persistence_core", "api_persistence_d1",
            "api_persistence_postgres", "api_db", "api_lib", "api_shared", "api_tools",
        ]
    ]
}

ael.Component("api_domain") {
    parent = ref.component("api")
    title = "Domain policies"
    statement = "Business policies owned by bounded contexts (billing, conversation, identity, learning, lms, media, operations, qa, search). Time is always passed in."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("domain_depends_only_on_domain")] }
        for c in [
            "api_entry", "api_trpc", "api_middleware", "api_runtime", "api_features", "api_application",
            "api_integrations", "api_repositories", "api_persistence_contracts", "api_persistence_core",
            "api_persistence_d1", "api_persistence_postgres", "api_db", "api_lib", "api_shared", "api_tools",
        ]
    ]
}

ael.Component("api_integrations") {
    parent = ref.component("api")
    title = "Integrations and runtime composition"
    statement = "External adapters and request-local composition that select implementations and supply runtime configuration to services."
}

# ---- Persistence --------------------------------------------------------------------

ael.Component("api_persistence_contracts") {
    parent = ref.component("api")
    title = "Persistence contracts"
    statement = "Backend-independent persistence ports used by services."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("application_depends_inward")] }
        for c in [
            "api_entry", "api_trpc", "api_middleware", "api_runtime", "api_features",
            "api_integrations", "api_repositories", "api_persistence_core", "api_persistence_d1",
            "api_persistence_postgres", "api_db", "api_lib", "api_shared", "api_tools",
        ]
    ]
}

ael.Component("api_repositories") {
    parent = ref.component("api")
    title = "Repository facades"
    statement = "Compatibility facades over the persistence contracts."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ]
}

ael.Component("api_persistence_core") {
    parent = ref.component("api")
    title = "Persistence factory and shared SQL policy"
    statement = "Backend selection and SQL policy fragments shared by the D1 and PostgreSQL implementations."
    forbids = [
        ael.Forbid(ref.component("api_features")) { per = [ref.decision("persistence_does_not_depend_on_features")] },
    ]
}

ael.Component("api_persistence_d1") {
    parent = ref.component("api")
    title = "D1 persistence"
    statement = "Cloudflare D1 implementations of the persistence contracts."
    forbids = [
        ael.Forbid(ref.component("api_features")) { per = [ref.decision("persistence_does_not_depend_on_features")] },
    ]
}

ael.Component("api_persistence_postgres") {
    parent = ref.component("api")
    title = "PostgreSQL persistence"
    statement = "PostgreSQL implementations of the persistence contracts."
    forbids = [
        ael.Forbid(ref.component("api_features")) { per = [ref.decision("persistence_does_not_depend_on_features")] },
    ]
}

ael.Component("api_db") {
    parent = ref.component("api")
    title = "Database schema and clients"
    statement = "Drizzle schemas, D1 and PostgreSQL connections and SQL helpers."
}

# ---- Shared code --------------------------------------------------------------------

ael.Component("api_lib") {
    parent = ref.component("api")
    title = "Libraries"
    statement = "Auth, encryption, rate limiting, queue, model and prompt helpers."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component("api_features")) { per = [ref.decision("shared_code_does_not_depend_on_features")] },
    ]
}

ael.Component("api_shared") {
    parent = ref.component("api")
    title = "Shared utilities"
    statement = "Errors, dates, path and policy helpers shared across layers."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component("api_features")) { per = [ref.decision("shared_code_does_not_depend_on_features")] },
    ]
}

ael.Component("api_tools") {
    parent = ref.component("api")
    title = "Agent tool definitions"
    statement = "Tool contracts and definitions that are adapted on the consumer side (chat, MCP)."
}

ael.Component("api_tooling") {
    parent = ref.component("api")
    title = "Scripts, migrations and tests"
    statement = "Build, migration, acceptance and ownership scripts, plus tests and type tests for apps/api."
}

# ---- Decisions ----------------------------------------------------------------------

ael.Decision("database_behind_persistence") {
    title = "Database SDKs stay behind persistence implementations"
    statement = "Domain, features, repositories, persistence contracts, lib, middleware, shared and tRPC code use persistence contracts and factories; database SDKs, schemas and adapters belong to persistence implementations."
    rationale = "Stated in apps/api/eslint.config.mjs (databaseImportMessage). It lets the same services run on D1 and PostgreSQL."
    governs = [
        ref.component("api_db"),
        ref.component("api_persistence_d1"),
        ref.component("api_persistence_postgres"),
        ref.component("api_persistence_contracts"),
    ]
}

ael.Decision("application_depends_inward") {
    title = "Application models and persistence ports depend inward only"
    statement = "Application models and persistence contracts depend only on application models, other ports and shared domain policies."
    rationale = "Stated in apps/api/eslint.config.mjs. Runtime adapters are composed in integrations, so services never construct their own database or provider clients."
    governs = [
        ref.component("api_application"),
        ref.component("api_persistence_contracts"),
        ref.component("api_integrations"),
    ]
}

ael.Decision("persistence_does_not_depend_on_features") {
    title = "Persistence implementations do not depend on features"
    statement = "Persistence implementations and the persistence factory must not import feature code. Features depend on persistence contracts, and integrations select the implementation."
    rationale = "Inferred from apps/api/README.md, which says source dependencies point inward and services import contracts while integrations select implementations. Unlike the other decisions, ESLint does not enforce it today. Existing violations are waived in .ael/changes/persistence-features-imports.k until the shared helpers move."
    governs = [
        ref.component("api_persistence_core"),
        ref.component("api_persistence_d1"),
        ref.component("api_persistence_postgres"),
    ]
}

ael.Decision("shared_code_does_not_depend_on_features") {
    title = "Shared code does not depend on features"
    statement = "lib and shared are used by features, integrations and persistence, so they must not import feature code. Reusable schemas, helpers and pure policies live in shared, lib or application."
    rationale = "Inferred from apps/api/README.md, which describes lib and shared as common code and features as the per-domain layer above them. ESLint does not enforce it yet."
    governs = [
        ref.component("api_lib"),
        ref.component("api_shared"),
    ]
}

ael.Decision("domain_depends_only_on_domain") {
    title = "Domain rules depend only on domain"
    statement = "Domain rules depend only on their own context, explicitly published domain policies and the shared kernel (@videoq/domain)."
    rationale = "Stated in apps/api/eslint.config.mjs. Domain decisions also require explicit operation time, so they never read the clock."
    governs = [ref.component("api_domain")]
}

# ---- Ownership ----------------------------------------------------------------------

impl.Bind(ref.component("api_entry")) {
    owns = [
        impl.glob("apps/api/src/app.ts"),
        impl.glob("apps/api/src/index.ts"),
        impl.glob("apps/api/src/types/**"),
    ]
}
impl.Bind(ref.component("api_trpc")) { owns = [impl.glob("apps/api/src/trpc/**")] }
impl.Bind(ref.component("api_middleware")) { owns = [impl.glob("apps/api/src/middleware/**")] }
impl.Bind(ref.component("api_runtime")) {
    owns = [
        impl.glob("apps/api/src/runtime/**"),
        impl.glob("apps/api/src/durable-objects/**"),
        impl.glob("apps/api/src/workflows/**"),
    ]
}
impl.Bind(ref.component("api_features")) { owns = [impl.glob("apps/api/src/features/**")] }
impl.Bind(ref.component("api_application")) { owns = [impl.glob("apps/api/src/application/**")] }
impl.Bind(ref.component("api_domain")) { owns = [impl.glob("apps/api/src/domain/**")] }
impl.Bind(ref.component("api_integrations")) { owns = [impl.glob("apps/api/src/integrations/**")] }
impl.Bind(ref.component("api_persistence_contracts")) { owns = [impl.glob("apps/api/src/persistence/contracts/**")] }
impl.Bind(ref.component("api_repositories")) { owns = [impl.glob("apps/api/src/repositories/**")] }
impl.Bind(ref.component("api_persistence_core")) {
    owns = [
        impl.glob("apps/api/src/persistence/*.ts"),
        impl.glob("apps/api/src/persistence/memory/**"),
    ]
}
impl.Bind(ref.component("api_persistence_d1")) { owns = [impl.glob("apps/api/src/persistence/d1/**")] }
impl.Bind(ref.component("api_persistence_postgres")) { owns = [impl.glob("apps/api/src/persistence/postgres/**")] }
impl.Bind(ref.component("api_db")) { owns = [impl.glob("apps/api/src/db/**")] }
impl.Bind(ref.component("api_lib")) { owns = [impl.glob("apps/api/src/lib/**")] }
impl.Bind(ref.component("api_shared")) { owns = [impl.glob("apps/api/src/shared/**")] }
impl.Bind(ref.component("api_tools")) { owns = [impl.glob("apps/api/src/tools/**")] }
impl.Bind(ref.component("api_tooling")) {
    owns = [
        impl.glob("apps/api/scripts/**"),
        impl.glob("apps/api/type-tests/**"),
        impl.glob("apps/api/*.ts"),
    ]
}

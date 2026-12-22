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

ael.Component("api_types") {
    parent = ref.component("api")
    title = "Runtime bindings types"
    statement = "Environment and bindings types shared by every layer. They describe the runtime and must not import feature code."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("lower_layers_reach_features_only_through_integrations")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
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
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("lower_layers_reach_features_only_through_integrations")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_runtime") {
    parent = ref.component("api")
    title = "Runtime hosts"
    statement = "Node.js host, background worker, prototype app, Durable Objects and Cloudflare workflows that run the same app in each environment."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("lower_layers_reach_features_only_through_integrations")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

# ---- Business layers ----------------------------------------------------------------

ael.Component("api_features") {
    parent = ref.component("api")
    title = "Features"
    statement = "Per-feature routes, schemas and use-case services, one component per folder under features/. Services receive dependencies instead of constructing database or provider clients."
}

ael.Component("api_feature_account") {
    parent = ref.component("api_features")
    title = "Feature: account"
    statement = "Account use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_admin", "api_feature_billing", "api_feature_chat", "api_feature_classroom",
            "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_admin") {
    parent = ref.component("api_features")
    title = "Feature: admin"
    statement = "Administrator and on-prem user management."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_billing") {
    parent = ref.component("api_features")
    title = "Feature: billing"
    statement = "Plans, checkout, Stripe webhooks and account-deletion billing steps."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_chat", "api_feature_classroom",
            "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_chat") {
    parent = ref.component("api_features")
    title = "Feature: chat"
    statement = "Chat routes, answer generation, evidence registry and answer streaming."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_classroom") {
    parent = ref.component("api_features")
    title = "Feature: classroom"
    statement = "Google Classroom OAuth, authorization and learner workflow."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_membership",
            "api_feature_qa", "api_feature_tags", "api_feature_tasks", "api_feature_teaching",
            "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_course_history") {
    parent = ref.component("api_features")
    title = "Feature: course-history"
    statement = "Course history use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_memberships", "api_feature_course_reports",
            "api_feature_courses", "api_feature_evidence", "api_feature_health", "api_feature_lms",
            "api_feature_lti", "api_feature_maintenance", "api_feature_material_management",
            "api_feature_mcp", "api_feature_media", "api_feature_membership", "api_feature_qa",
            "api_feature_tags", "api_feature_tasks", "api_feature_teaching", "api_feature_videos",
            "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_course_memberships") {
    parent = ref.component("api_features")
    title = "Feature: course-memberships"
    statement = "Course invitations, delivery and membership use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_reports",
            "api_feature_courses", "api_feature_evidence", "api_feature_health", "api_feature_lms",
            "api_feature_lti", "api_feature_maintenance", "api_feature_material_management",
            "api_feature_mcp", "api_feature_media", "api_feature_membership", "api_feature_qa",
            "api_feature_tags", "api_feature_tasks", "api_feature_teaching", "api_feature_videos",
            "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_course_reports") {
    parent = ref.component("api_features")
    title = "Feature: course-reports"
    statement = "Course report use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_courses", "api_feature_evidence", "api_feature_health", "api_feature_lms",
            "api_feature_lti", "api_feature_maintenance", "api_feature_material_management",
            "api_feature_mcp", "api_feature_media", "api_feature_membership", "api_feature_qa",
            "api_feature_tags", "api_feature_tasks", "api_feature_teaching", "api_feature_videos",
            "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_courses") {
    parent = ref.component("api_features")
    title = "Feature: courses"
    statement = "Course use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_evidence", "api_feature_health",
            "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_evidence") {
    parent = ref.component("api_features")
    title = "Feature: evidence"
    statement = "Video, scene and course evidence services used by answers and tools."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_health",
            "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_health") {
    parent = ref.component("api_features")
    title = "Feature: health"
    statement = "Health check route."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_lms") {
    parent = ref.component("api_features")
    title = "Feature: lms"
    statement = "Native LMS connections (Moodle): routes, pairing, uploads and teacher services."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_maintenance", "api_feature_material_management",
            "api_feature_mcp", "api_feature_media", "api_feature_membership", "api_feature_qa",
            "api_feature_tags", "api_feature_tasks", "api_feature_teaching", "api_feature_videos",
            "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_lti") {
    parent = ref.component("api_features")
    title = "Feature: lti"
    statement = "LTI 1.3 tool: registration, launch, learner views and the shared launch layout used by the Classroom flow."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_courses", "api_feature_evidence", "api_feature_health", "api_feature_lms",
            "api_feature_mcp", "api_feature_media", "api_feature_membership", "api_feature_qa",
            "api_feature_tags", "api_feature_tasks", "api_feature_teaching", "api_feature_videos",
            "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_maintenance") {
    parent = ref.component("api_features")
    title = "Feature: maintenance"
    statement = "Scheduled maintenance: scene index, uploads, retention and refresh jobs."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_teaching",
            "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_material_management") {
    parent = ref.component("api_features")
    title = "Feature: material-management"
    statement = "Material management use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_mcp", "api_feature_media", "api_feature_membership", "api_feature_qa",
            "api_feature_tags", "api_feature_tasks", "api_feature_teaching", "api_feature_videos",
            "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_mcp") {
    parent = ref.component("api_features")
    title = "Feature: mcp"
    statement = "MCP server routes and evidence tools."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_media", "api_feature_membership",
            "api_feature_qa", "api_feature_tags", "api_feature_tasks", "api_feature_teaching",
            "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_media") {
    parent = ref.component("api_features")
    title = "Feature: media"
    statement = "Media playback, paths and learning playback services."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_membership",
            "api_feature_qa", "api_feature_tags", "api_feature_tasks", "api_feature_teaching",
            "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_membership") {
    parent = ref.component("api_features")
    title = "Feature: membership"
    statement = "Membership and entitlement use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_qa", "api_feature_tags", "api_feature_tasks", "api_feature_teaching",
            "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_qa") {
    parent = ref.component("api_features")
    title = "Feature: qa"
    statement = "QA use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_tags") {
    parent = ref.component("api_features")
    title = "Feature: tags"
    statement = "Tag use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tasks", "api_feature_teaching",
            "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_tasks") {
    parent = ref.component("api_features")
    title = "Feature: tasks"
    statement = "External task use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_teaching",
            "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_teaching") {
    parent = ref.component("api_features")
    title = "Feature: teaching"
    statement = "Teaching routes and use cases."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_videos") {
    parent = ref.component("api_features")
    title = "Feature: videos"
    statement = "Video upload, catalog and management."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_feature_worker_internal") {
    parent = ref.component("api_features")
    title = "Feature: worker-internal"
    statement = "Internal routes called by the worker: transcription and reindexing."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("database_behind_persistence")] }
        for c in ["api_db", "api_persistence_d1", "api_persistence_postgres"]
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("features_depend_one_way")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos",
        ]
    ]
}

ael.Component("api_application") {
    parent = ref.component("api")
    title = "Application models"
    statement = "Use-case models, failures and proof types shared by services and persistence ports."
    forbids = [
        ael.Forbid(ref.component(c)) { per = [ref.decision("application_depends_inward")] }
        for c in [
            "api_entry", "api_trpc", "api_middleware", "api_runtime", 
            "api_integrations", "api_repositories", "api_persistence_core", "api_persistence_d1",
            "api_persistence_postgres", "api_db", "api_lib", "api_shared", "api_tools",
        ] + [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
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
            "api_entry", "api_trpc", "api_middleware", "api_runtime", "api_application",
            "api_integrations", "api_repositories", "api_persistence_contracts", "api_persistence_core",
            "api_persistence_d1", "api_persistence_postgres", "api_db", "api_lib", "api_shared", "api_tools",
        ] + [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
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
            "api_entry", "api_trpc", "api_middleware", "api_runtime", 
            "api_integrations", "api_repositories", "api_persistence_core", "api_persistence_d1",
            "api_persistence_postgres", "api_db", "api_lib", "api_shared", "api_tools",
        ] + [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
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
    ] + [
        ael.Forbid(ref.component(c)) { per = [ref.decision("lower_layers_reach_features_only_through_integrations")] }
        for c in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ]
}

ael.Component("api_persistence_core") {
    parent = ref.component("api")
    title = "Persistence factory and shared SQL policy"
    statement = "Backend selection and SQL policy fragments shared by the D1 and PostgreSQL implementations."
    forbids = [
        ael.Forbid(ref.component(f)) { per = [ref.decision("persistence_does_not_depend_on_features")] } for f in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ] + [
        ael.Forbid(ref.component("api_repositories")) { per = [ref.decision("persistence_below_repository_facades")] }
        ael.Forbid(ref.component("api_integrations")) { per = [ref.decision("persistence_below_integrations")] }
    ]
}

ael.Component("api_persistence_d1") {
    parent = ref.component("api")
    title = "D1 persistence"
    statement = "Cloudflare D1 implementations of the persistence contracts."
    forbids = [
        ael.Forbid(ref.component(f)) { per = [ref.decision("persistence_does_not_depend_on_features")] } for f in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ] + [
        ael.Forbid(ref.component("api_repositories")) { per = [ref.decision("persistence_below_repository_facades")] }
        ael.Forbid(ref.component("api_integrations")) { per = [ref.decision("persistence_below_integrations")] }
    ]
}

ael.Component("api_persistence_postgres") {
    parent = ref.component("api")
    title = "PostgreSQL persistence"
    statement = "PostgreSQL implementations of the persistence contracts."
    forbids = [
        ael.Forbid(ref.component(f)) { per = [ref.decision("persistence_does_not_depend_on_features")] } for f in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
    ] + [
        ael.Forbid(ref.component("api_repositories")) { per = [ref.decision("persistence_below_repository_facades")] }
        ael.Forbid(ref.component("api_integrations")) { per = [ref.decision("persistence_below_integrations")] }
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
        ael.Forbid(ref.component(f)) { per = [ref.decision("shared_code_does_not_depend_on_features")] } for f in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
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
        ael.Forbid(ref.component(f)) { per = [ref.decision("shared_code_does_not_depend_on_features")] } for f in [
            "api_feature_account", "api_feature_admin", "api_feature_billing", "api_feature_chat",
            "api_feature_classroom", "api_feature_course_history", "api_feature_course_memberships",
            "api_feature_course_reports", "api_feature_courses", "api_feature_evidence",
            "api_feature_health", "api_feature_lms", "api_feature_lti", "api_feature_maintenance",
            "api_feature_material_management", "api_feature_mcp", "api_feature_media",
            "api_feature_membership", "api_feature_qa", "api_feature_tags", "api_feature_tasks",
            "api_feature_teaching", "api_feature_videos", "api_feature_worker_internal",
        ]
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

ael.Decision("persistence_below_repository_facades") {
    title = "Persistence implementations do not import repository facades"
    statement = "Repository facades are pass-throughs over persistence. Persistence implementations and the persistence factory must not import them; helpers they share live in persistence."
    rationale = "The only such imports were six D1 and PostgreSQL repositories using repositories/video-mapping. Moving it to persistence/video-mapping.ts, with repositories/video-repository.ts re-exporting it, removed them."
    governs = [
        ref.component("api_persistence_core"),
        ref.component("api_persistence_d1"),
        ref.component("api_persistence_postgres"),
    ]
}

ael.Decision("persistence_below_integrations") {
    title = "Persistence does not import integrations"
    statement = "Integrations compose features and adapters above persistence. Persistence implementations and the persistence factory must not import them; storage helpers they need live in lib."
    rationale = "The only such imports were persistence/video-mapping.ts and the D1 and PostgreSQL multipart upload repositories using integrations/media. Moving it to lib/media.ts, with integrations/media.ts re-exporting it, removed them."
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

ael.Decision("features_depend_one_way") {
    title = "Features depend on each other in one direction only"
    statement = "A feature folder may import another feature only where the dependency is declared in the feature graph: classroom and lms build on lti; lti uses chat, course-reports, maintenance and material-management; maintenance uses tasks; classroom uses media. Anything else goes through shared, application or integrations, and there are no cycles."
    rationale = "The only feature-to-feature imports are 19 imports on 8 edges, and they form a DAG once the classroom layout lives in lti, the provider registry lives in shared and the lti materials-client facade is gone. Making that graph the allow-list keeps it acyclic."
    governs = [ref.component("api_features")]
}

ael.Decision("lower_layers_reach_features_only_through_integrations") {
    title = "Repository facades, bindings types, middleware and runtime hosts reach features only through integrations"
    statement = "These layers sit below or beside features. Repository facades are pass-throughs over persistence contracts. Bindings types, middleware and runtime hosts (Node host, Durable Objects, workflows) take what they need from integrations, lib, shared or application. Building feature services from a runtime configuration happens in integrations or app.ts. tRPC handlers and agent tools may still call feature services as interface adapters."
    rationale = "Moving the service-building functions out of repositories, the LearningAuthorization type import to application, RETENTION_CRON to the integrations re-export and the maintenance wakeup lookup into integrations left no import from these layers to features."
    governs = [
        ref.component("api_repositories"),
        ref.component("api_types"),
        ref.component("api_middleware"),
        ref.component("api_runtime"),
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
    ]
}
impl.Bind(ref.component("api_types")) { owns = [impl.glob("apps/api/src/types/**")] }
impl.Bind(ref.component("api_trpc")) { owns = [impl.glob("apps/api/src/trpc/**")] }
impl.Bind(ref.component("api_middleware")) { owns = [impl.glob("apps/api/src/middleware/**")] }
impl.Bind(ref.component("api_runtime")) {
    owns = [
        impl.glob("apps/api/src/runtime/**"),
        impl.glob("apps/api/src/durable-objects/**"),
        impl.glob("apps/api/src/workflows/**"),
    ]
}
impl.Bind(ref.component("api_feature_account")) { owns = [impl.glob("apps/api/src/features/account/**")] }
impl.Bind(ref.component("api_feature_admin")) { owns = [impl.glob("apps/api/src/features/admin/**")] }
impl.Bind(ref.component("api_feature_billing")) { owns = [impl.glob("apps/api/src/features/billing/**")] }
impl.Bind(ref.component("api_feature_chat")) { owns = [impl.glob("apps/api/src/features/chat/**")] }
impl.Bind(ref.component("api_feature_classroom")) { owns = [impl.glob("apps/api/src/features/classroom/**")] }
impl.Bind(ref.component("api_feature_course_history")) { owns = [impl.glob("apps/api/src/features/course-history/**")] }
impl.Bind(ref.component("api_feature_course_memberships")) { owns = [impl.glob("apps/api/src/features/course-memberships/**")] }
impl.Bind(ref.component("api_feature_course_reports")) { owns = [impl.glob("apps/api/src/features/course-reports/**")] }
impl.Bind(ref.component("api_feature_courses")) { owns = [impl.glob("apps/api/src/features/courses/**")] }
impl.Bind(ref.component("api_feature_evidence")) { owns = [impl.glob("apps/api/src/features/evidence/**")] }
impl.Bind(ref.component("api_feature_health")) { owns = [impl.glob("apps/api/src/features/health/**")] }
impl.Bind(ref.component("api_feature_lms")) { owns = [impl.glob("apps/api/src/features/lms/**")] }
impl.Bind(ref.component("api_feature_lti")) { owns = [impl.glob("apps/api/src/features/lti/**")] }
impl.Bind(ref.component("api_feature_maintenance")) { owns = [impl.glob("apps/api/src/features/maintenance/**")] }
impl.Bind(ref.component("api_feature_material_management")) { owns = [impl.glob("apps/api/src/features/material-management/**")] }
impl.Bind(ref.component("api_feature_mcp")) { owns = [impl.glob("apps/api/src/features/mcp/**")] }
impl.Bind(ref.component("api_feature_media")) { owns = [impl.glob("apps/api/src/features/media/**")] }
impl.Bind(ref.component("api_feature_membership")) { owns = [impl.glob("apps/api/src/features/membership/**")] }
impl.Bind(ref.component("api_feature_qa")) { owns = [impl.glob("apps/api/src/features/qa/**")] }
impl.Bind(ref.component("api_feature_tags")) { owns = [impl.glob("apps/api/src/features/tags/**")] }
impl.Bind(ref.component("api_feature_tasks")) { owns = [impl.glob("apps/api/src/features/tasks/**")] }
impl.Bind(ref.component("api_feature_teaching")) { owns = [impl.glob("apps/api/src/features/teaching/**")] }
impl.Bind(ref.component("api_feature_videos")) { owns = [impl.glob("apps/api/src/features/videos/**")] }
impl.Bind(ref.component("api_feature_worker_internal")) { owns = [impl.glob("apps/api/src/features/worker-internal/**")] }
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

/**
 * Worker のバインディングと Hono の Variables（リクエストスコープの値）。
 * Cloudflare リソースと wrangler vars は `npm run cf-typegen` の生成型を使う。
 * オンプレでは文字列設定を読み替え、Cloudflare リソースを Node 用の接続先で置き換える。
 */
import type pg from "pg";
import type { RateLimitBackend } from "../lib/rate-limit";
import type { LearningAuthorization } from "../application/lti-authorization";
import type { OptionalSecret } from "../lib/secret-binding";

type SecretBindings = {
  WORKER_INTERNAL_API_SECRET?: string;
  /** Optional: the previous worker key, accepted only while rotating (#1973). */
  WORKER_INTERNAL_API_SECRET_PREVIOUS?: string;
  BETTER_AUTH_SECRET?: string;
  AUTH_JWT_SECRET?: string;
  USER_SECRET_ENCRYPTION_KEY: string;
  /** Optional rotation predecessor: decrypt-only, never used to encrypt. */
  USER_SECRET_ENCRYPTION_KEY_PREVIOUS?: string;
  TRANSCRIPTAPI_API_KEY?: string;
  /** A Secrets Store binding in production Workers, so the value stays out of Terraform (#1972). */
  YOUTUBE_DATA_API_KEY?: Exclude<OptionalSecret, undefined>;
  /** Google OAuth client for YouTube channel verification (#2176); unset disables it. Secrets Store bindings in production. */
  YOUTUBE_OAUTH_CLIENT_ID?: Exclude<OptionalSecret, undefined>;
  YOUTUBE_OAUTH_CLIENT_SECRET?: Exclude<OptionalSecret, undefined>;
  CLASSROOM_CLIENT_ID?: string;
  CLASSROOM_CLIENT_SECRET?: string;
  CLASSROOM_CONFIG?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  OPENAI_API_KEY?: string;
  MAILGUN_API_KEY?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  SQS_MEDIA_QUEUE_URL?: string;
  SQS_SEARCH_QUEUE_URL?: string;
  SQS_ACCOUNT_QUEUE_URL?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
};

// Keep generated binding names/types, while allowing deployment-specific string
// values and runtimes without Cloudflare resources.
// Workflow generated types refer back to their entrypoint. Break that cycle
// at the runtime boundary, just as Vectorize v2 is adapted below.
type GeneratedBindings = Omit<CloudflareBindings, "SEARCH_INDEX_WORKFLOW">;
type RuntimeStrings = {
  [K in keyof GeneratedBindings as NonNullable<GeneratedBindings[K]> extends string ? K : never]: string;
};
type PlatformResources = {
  [K in keyof GeneratedBindings as NonNullable<GeneratedBindings[K]> extends string ? never : K]?: GeneratedBindings[K];
};

export type Bindings = Omit<RuntimeStrings, keyof SecretBindings | "OPENAI_BASE_URL" | "LLM_BASE_URL" | "LLM_MAX_TOKENS"> &
  Omit<PlatformResources, "SCENE_VECTORIZE_1536" | "SCENE_VECTORIZE_768"> &
  SecretBindings & {
    /** "true" opts in to replacing never-fetched YouTube descriptions (#1963). */
    YOUTUBE_DESCRIPTION_BACKFILL?: string;
    OPERATIONAL_POLICY_WEBHOOK_URL?: string;
    OPERATIONAL_POLICY_WEBHOOK_TOKEN?: string;
    RUNTIME?: "node";
    SEARCH_INDEX_WORKFLOW?: Workflow<unknown>;
    ACCOUNT_JOB_BACKEND?: "sqs" | "cloudflare";
    SEARCH_JOB_BACKEND?: "sqs" | "cloudflare";
    DEFAULT_MONTHLY_UPLOAD_LIMIT_GB?: string;
    DEPLOYMENT_EDITION?: "cloud" | "onprem";
    DATABASE_URL?: string;
    DB?: D1Database;
    // Wrangler generates the beta VectorizeIndex type; these bindings use v2.
    SCENE_VECTORIZE_1536?: import("@cloudflare/workers-types").Vectorize;
    SCENE_VECTORIZE_768?: import("@cloudflare/workers-types").Vectorize;
    PERSISTENCE_BACKEND?: "d1" | "postgres";
    MIGRATION_ALLOW_CLOUD_POSTGRES?: "true";
    /** Unset/running serves traffic; any other value pauses new application work. */
    MIGRATION_TRAFFIC_STATE?: string;
    /** Comma-separated `upload`/`chat`/`youtube_import`; unset keeps all features running. */
    FEATURE_KILL_SWITCHES?: string;
    /** `operator` makes VideoQ pay TranscriptAPI and enforces import allowances (#2174); unset keeps `user`. */
    YOUTUBE_IMPORT_FUNDING?: string;
    /** Operator-wide caps on YouTube imports under operator funding; unset means no cap, invalid means zero. */
    YOUTUBE_IMPORT_GLOBAL_DAILY_LIMIT?: string;
    YOUTUBE_IMPORT_GLOBAL_MONTHLY_LIMIT?: string;
    /** Public courses rollout (#2175, #2181): `off` (unset), `allowlist` or `open`. */
    PUBLIC_COURSES_STAGE?: string;
    /** `on` lets eligible public courses be indexed by search engines; anything else keeps `noindex`. */
    PUBLIC_COURSES_INDEXING?: string;
    /** Operator-wide cap on public-course answers per rolling 24 hours (#2177); unset uses the default. */
    PUBLIC_COURSES_DAILY_ANSWER_LIMIT?: string;
    /** Stage 2 (#2181): how many courses one owner may have published; unset means no cap. */
    PUBLIC_COURSES_PER_OWNER_LIMIT?: string;
    /** Only the long-lived Node runtime supplies a shared pool. */
    DATABASE_POOL?: pg.Pool;
    RATE_LIMIT_BACKEND?: RateLimitBackend;
    // 互換用の任意設定。
    OPENAI_BASE_URL?: string;
    LLM_BASE_URL?: string;
    LLM_API_KEY?: string;
    /** Runtime-supplied HTTP transport for bounded Node inference requests. */
    LLM_FETCH?: typeof fetch;
    LLM_MAX_TOKENS?: string;
    EMBEDDING_BASE_URL?: string;
    EMBEDDING_API_KEY?: string;
    EMBEDDING_REVISION?: string;
    EMBEDDING_PREPROCESSING?: string;
    EMBEDDING_PROFILE?: string;
    EMBEDDING_PROVIDER?: string;
    LLM_REASONING_EFFORT?: "none" | "minimal" | "low" | "medium" | "high";
    LLM_SEPARATE_TOOL_SCHEMA?: string;
    LLM_PRESERVE_TOOL_REASONING?: string;
    LLM_REQUEST_TIMEOUT_MS?: string;
    LLM_STREAM_TIMEOUT_MS?: string;
    AWS_SESSION_TOKEN?: string;
    R2_S3_INTERNAL_ENDPOINT?: string;

    STRIPE_AUTOMATIC_TAX?: string;
    /** Optional LTI override (JSON), or false to disable automatic HTTPS configuration. */
    LTI_CONFIG?: string;
    /** Optional operator key-ring override; normally generated and encrypted in the DB. */
    LTI_TOOL_KEYS?: string;
  };

// ミドルウェアが c.set/c.get で受け渡す値
type Variables = {
  nativeLearningAuthorization?: LearningAuthorization;
  requestId: string;
  userId?: string;
  // 認証経路。share = 共有スラッグ経由の匿名アクセス。
  authVia?: "apikey" | "session" | "share" | "oauth";
  // API キー認証時の access_level（"all" | "read_only"）。scope 判定に使う。
  apiKeyAccessLevel?: string;
};

export type AppEnv = { Bindings: Bindings; Variables: Variables };

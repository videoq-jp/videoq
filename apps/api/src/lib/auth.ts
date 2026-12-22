import { initializeAccount } from "../application/identity/account-registration";
import { createGoogleAccountProfile } from "../application/identity/google-account";
import { defaultApiKeyPermissions } from "../domain/lms/resource-access";
export { usernameFromEmail } from "../domain/identity/username";
import { API_KEY_RATE_LIMIT } from "./api-key-policy";
import { features } from "./deployment";
import { betterAuth, type DBAdapterInstance } from "better-auth";
import { apiKey } from "@better-auth/api-key";
import { oauthProvider } from "@better-auth/oauth-provider";
import {
  admin,
  jwt,
  magicLink,
  username,
} from "better-auth/plugins";
import type { Bindings } from "../types/bindings";
import { sendMail } from "./mail";
import { authLogger, summarizeAuthApiError } from "./auth-error-log";
import { rateLimitBackend } from "./rate-limit";
import { MCP_OAUTH_SCOPES } from "./mcp-auth";
import { resolveSignupQuotaDefaults } from "../shared/signup-quota";
import { videoqAuthSecurity, videoqOAuthAccountPolicy } from "./auth-security";
import { videoqResourceAccess } from "./auth-access";
import type { OAuthGrantRepository } from "../persistence/contracts/oauth-grant-repository";

function trustedOrigins(env: Bindings): string[] {
  return (env.CORS_ALLOW_ORIGIN ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function authSecret(env: Bindings): string {
  const secret = env.BETTER_AUTH_SECRET?.trim() || env.AUTH_JWT_SECRET?.trim();
  if (!secret) throw new Error("BETTER_AUTH_SECRET is required");
  return secret;
}

/** The first email approves the change; only the second completes it. */
function emailChangeMailUrl(url: string, stage: "approval" | "verification"): string {
  const link = new URL(url);
  const callbackURL = link.searchParams.get("callbackURL");
  if (!callbackURL) return url;
  const callback = new URL(callbackURL, link);
  // Leave other callers' callback pages unchanged. This is a display hint for
  // the app's confirmation page, never an authorization or verification check.
  if (!/^\/(?:en\/|ja\/)?change-email\/?$/.test(callback.pathname)) return url;
  if (stage === "approval") callback.searchParams.set("step", "verify-new");
  else if (callback.searchParams.get("step") === "verify-new") callback.searchParams.delete("step");
  else return url;
  link.searchParams.set("callbackURL", callback.href);
  return link.href;
}

export function authBaseURL(env: Bindings, fallback = "http://localhost"): string {
  return (
    env.BETTER_AUTH_URL?.trim() ||
    env.OAUTH_ISSUER_URL?.trim() ||
    env.FRONTEND_URL?.trim() ||
    fallback
  ).replace(/\/+$/, "");
}

/** OAuth access tokenの発行・検証で共有する唯一のresource audience。 */
export const oauthResourceAudience = (env: Bindings): string =>
  `${authBaseURL(env)}/api/mcp`;

export function oauthProviderConfig(env: Bindings) {
  const resource = oauthResourceAudience(env);
  return {
    scopes: [...MCP_OAUTH_SCOPES],
    grantTypes: ["authorization_code", "refresh_token"],
    extensions: [videoqOAuthAccountPolicy],
    // Accept native JWT expiry instead of a database consent check on every
    // request. Bound both resource JWTs and resource-less opaque access tokens.
    accessTokenExpiresIn: 5 * 60,
    resources: [
      {
        identifier: resource,
        name: "VideoQ MCP",
        allowedScopes: [...MCP_OAUTH_SCOPES],
        accessTokenTtl: 5 * 60,
      },
    ],
    resourceSeedMode: "merge" as const,
    clientRegistrationDefaultResources: [resource],
    clientRegistrationAllowedResources: [resource],
    loginPage: "/login",
    consentPage: "/consent",
    // MCP clients (Claude etc.) need unauthenticated DCR for public clients.
    allowDynamicClientRegistration: true,
    allowUnauthenticatedClientRegistration: true,
    // Confidential clients from DCR get a bounded secret lifetime.
    clientRegistrationClientSecretExpiration: "30d",
    rateLimit: {
      register: { window: 60, max: 5 },
      token: { window: 60, max: 20 },
      authorize: { window: 60, max: 30 },
    },
    // The Hono app explicitly exposes the RFC 8414 issuer-path route.
    silenceWarnings: { oauthAuthServerConfig: true },
  };
}

type AuthRateLimitStorage = NonNullable<
  NonNullable<Parameters<typeof betterAuth>[0]["rateLimit"]>["customStorage"]
>;

/** Better Auth 側のレート制限窓。DO に載るのでこの値が全 isolate 共通になる。 */
const AUTH_RATE_LIMIT_WINDOW_SEC = 60;

/** ログイン・パスワード再設定リンクの有効期限（秒）。 */
const AUTH_LINK_TTL_SEC = 15 * 60;

/**
 * Better Auth のレート制限を RateLimiter Durable Object に載せる。
 *
 * 既定の `memory` ストレージは isolate ごとに独立するため、Workers では
 * ログイン・登録・OAuth の制限を、別 isolate に当たるだけで
 * 迂回できてしまう。DO なら 1 キー = 1 インスタンスで直列化される。
 */
export function durableRateLimitStorage(env: Bindings): AuthRateLimitStorage {
  const backend = rateLimitBackend(env);
  // アプリ側スコープ（`throttle_*`）とキー空間を分ける。
  const scoped = (key: string) => `better_auth_${key}`;
  return {
    async consume(key, rule) {
      const { allowed, retryAfterSec } = await backend.consume(
        scoped(key),
        rule.max,
        rule.window,
      );
      return { allowed, retryAfter: allowed ? null : retryAfterSec };
    },
  };
}

/**
 * Per-request Better Auth configuration with injected persistence operations.
 * Do not reuse across requests — the adapter lifetime belongs to the caller.
 * The browser profile serves session reads and deployment-specific sign-in;
 * MCP/OAuth/API-key callers must use the default full profile.
 */
export type AuthPersistence = {
  adapter: DBAdapterInstance;
  usernameExists: (candidate: string) => Promise<boolean>;
  /** Atomic override for adapters without interactive transactions. */
  oauthGrants?: OAuthGrantRepository;
};

export function createAuthWithPersistence(env: Bindings, persistence: AuthPersistence, profile: "full" | "browser" = "full", delivery?: { passwordReset: (link: { url: string; token: string }) => Promise<void> }) {
  const onprem = !features(env).publicSignup;
  const quota = resolveSignupQuotaDefaults(env);
  const baseURL = authBaseURL(env);
  const googleClientId = env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  const googleEnabled = features(env).googleLogin && Boolean(googleClientId && googleClientSecret);
  const oauthConfig = oauthProviderConfig(env);
  const security = videoqAuthSecurity(oauthConfig, persistence.oauthGrants);

  return betterAuth({
    database: persistence.adapter,
    secret: authSecret(env),
    baseURL,
    basePath: "/api/auth",
    trustedOrigins: trustedOrigins(env),
    logger: authLogger,
    onAPIError: {
      errorURL: `${(env.FRONTEND_URL ?? baseURL).replace(/\/+$/, "")}/login`,
      onError: (error) => {
        console.error(
          JSON.stringify({
            level: "error",
            event: "better_auth_api_error",
            ...summarizeAuthApiError(error),
          }),
        );
      },
    },
    // OAuth provider owns /oauth2/token; disable BA's first-party /token alias.
    disabledPaths: onprem ? ["/token", "/sign-up/email"] : [
      "/token", "/sign-in/email", "/sign-in/username", "/sign-up/email",
      "/request-password-reset", "/reset-password", "/change-password", "/set-password",
      "/admin/set-user-password",
    ],
    verification: onprem ? {
      storeIdentifier: { default: "plain", overrides: { "reset-password:": "hashed" } },
    } : undefined,
    emailAndPassword: onprem ? {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: AUTH_LINK_TTL_SEC,
      sendResetPassword: async ({ url, token }) => {
        if (!delivery) throw new Error("Password reset links must be issued by an administrator");
        await delivery.passwordReset({ url, token });
      },
    } : { enabled: false },
    emailVerification: {
      sendOnSignUp: features(env).publicSignup,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendMail(env, user.email, "[VideoQ] メールアドレスの確認", [
          "VideoQ のメールアドレス確認リクエストを受け付けました。",
          "以下のURLをクリックして、このメールアドレスの確認を完了させてください。",
          "",
          emailChangeMailUrl(url, "verification"),
        ]);
      },
    },
    socialProviders: googleEnabled
      ? {
          google: {
            clientId: googleClientId!,
            clientSecret: googleClientSecret!,
            prompt: "select_account",
            requireEmailVerification: true,
            mapProfileToUser: async (profile) => {
              return createGoogleAccountProfile({
                email: profile.email, displayName: profile.name, hostedDomain: profile.hd,
                verifiedEmail: profile.email_verified, image: profile.picture,
              }, { usernameExists: persistence.usernameExists, newId: () => crypto.randomUUID() });
            },
          },
        }
      : {},
    account: {
      // Encrypt provider access/refresh tokens with the auth secret at rest.
      // Better Auth still accepts legacy plaintext tokens during the transition.
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
      },
    },
    user: {
      additionalFields: {
        quotaSource: { type: "string", required: false, defaultValue: features(env).billing ? "plan" : "admin", input: false },
        maxVideoUploadSizeMb: {
          type: "number",
          required: true,
          defaultValue: quota.maxVideoUploadSizeMb,
          input: false,
        },
        aiAnswersLimit: {
          type: "number",
          required: false,
          defaultValue: quota.aiAnswersLimit,
          input: false,
        },
        isOverQuota: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
        },
        processingLimitMinutes: {
          type: "number",
          required: false,
          defaultValue: quota.processingLimitMinutes,
          input: false,
        },
        monthlyUploadLimitGb: {
          type: "number", required: false, defaultValue: quota.monthlyUploadLimitGb, input: false,
        },
        storageLimitGb: {
          type: "number",
          required: false,
          defaultValue: quota.storageLimitGb,
          input: false,
        },
        usedAiAnswers: {
          type: "number",
          required: true,
          defaultValue: 0,
          input: false,
        },
        usedProcessingSeconds: {
          type: "number",
          required: true,
          defaultValue: 0,
          input: false,
        },
        usedStorageBytes: {
          type: "number",
          required: true,
          defaultValue: 0,
          input: false,
        },
        firstName: {
          type: "string",
          required: true,
          defaultValue: "",
          input: false,
        },
        lastName: {
          type: "string",
          required: true,
          defaultValue: "",
          input: false,
        },
      },
      changeEmail: {
        enabled: true,
        sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
          await sendMail(env, user.email, "[VideoQ] メールアドレス変更の承認", [
            "VideoQ のメールアドレス変更リクエストを受け付けました。",
            `現在のアカウント: ${user.email}`,
            `変更先のメールアドレス: ${newEmail}`,
            "変更を承認する場合は、以下のURLをクリックしてください。承認後、新しいメールアドレスへ確認メールを送信します。",
            "",
            emailChangeMailUrl(url, "approval"),
            "",
            "このリクエストに心当たりがない場合は、リンクを開かないでください。",
          ]);
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        // All Better Auth endpoints must observe suspension and revocation.
        enabled: false,
      },
    },
    advanced: {
      // Keep origin/CSRF enforcement identical in tests and deployed Workers.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      // Better Auth default: string UUIDs for all models including user.
      database: {
        generateId: () => crypto.randomUUID(),
      },
      // Cloudflare Workers uses a single, edge-controlled client IP header.
      // X-Forwarded-For keeps the local Caddy reverse proxy usable; Better Auth
      // rejects multi-hop values unless trusted proxies are configured.
      ipAddress: {
        ipAddressHeaders: env.RUNTIME === "node"
          ? ["x-videoq-client-ip"]
          : ["cf-connecting-ip", "x-forwarded-for"],
      },
      useSecureCookies: env.ENVIRONMENT === "production",
      defaultCookieAttributes: {
        sameSite: "lax",
        httpOnly: true,
        path: "/",
      },
    },
    rateLimit: {
      enabled: true,
      window: AUTH_RATE_LIMIT_WINDOW_SEC,
      max: 100,
      // serverless では memory ストレージが isolate 間で共有されない。
      customStorage: durableRateLimitStorage(env),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const q = resolveSignupQuotaDefaults(env);
            return { data: await initializeAccount(user, q, {
              usernameExists: persistence.usernameExists, newId: () => crypto.randomUUID(),
            }) };
          },
        },
      },
    },
    plugins: [
      ...(onprem ? [] : [magicLink({
        expiresIn: AUTH_LINK_TTL_SEC,
        storeToken: "hashed",
        disableSignUp: !features(env).publicSignup,
        sendMagicLink: async ({ email, url }) => {
          await sendMail(env, email, "[VideoQ] ログインリンク / Sign-in link", [
            "以下のリンクから VideoQ にログインしてください。リンクは15分間有効で、1回だけ使用できます。",
            "Sign in to VideoQ using the link below. It expires in 15 minutes and can be used once.",
            "", url, "",
            "心当たりがない場合は、このメールを破棄してください。 / If you did not request this, ignore this email.",
          ]);
        },
      })]),
      username({
        minUsernameLength: 3,
        maxUsernameLength: 150,
      }),
      admin({
        defaultRole: "user",
        adminRoles: ["admin"],
      }),
      // Session reads and Google sign-in do not serve MCP/OAuth-provider/API-key
      // endpoints. Avoid rebuilding those plugins (including OAuth resource
      // seeding) on every browser request under the Free Worker's CPU budget.
      // Keep username/admin/security and the same account policy in both profiles.
      ...(profile === "full" ? [
        apiKey(["default", "read-write"].map((configId) => ({
          configId,
          defaultPrefix: "vq_",
          rateLimit: API_KEY_RATE_LIMIT,
          apiKeyHeaders: ["x-api-key"],
          permissions: {
            defaultPermissions: defaultApiKeyPermissions(configId),
          },
          startingCharactersConfig: {
            shouldStore: true,
            charactersLength: 8,
          },
        }))),
        jwt(),
        oauthProvider({ ...oauthConfig, customTokenResponseFields: security.tokenResponseFields }),
      ] : []),
      security,
      ...(profile === "full" ? [videoqResourceAccess(env, oauthResourceAudience(env))] : []),
    ],
  });
}

import type { YoutubeChannelProcedure } from "./public-courses";
import type { Context } from "hono";
import * as userRepository from "../../repositories/user-repository";
import { listConnectedApps, listIntegrationApiKeys } from "../../repositories/account-integrations-repository";
import { accountCredentials } from "../../integrations/account-credentials";
import { youtubeImportStatus } from "../../integrations/youtube-import-admission";
import type { AppEnv } from "../../types/bindings";
import { requireUserId, rpcError, type HandlersFor } from "./shared";

export function accountHandlers(
  c: Context<AppEnv>,
  authenticatedUserId: string | null,
): Omit<HandlersFor<"account">, YoutubeChannelProcedure> {
  const userId = () => requireUserId(authenticatedUserId);
  const credentials = accountCredentials(c.env, userId);
  return {
    "account.integrationApiKeys": async () => listIntegrationApiKeys(c.env, userId()),
    "account.connectedApps": async () => listConnectedApps(c.env, userId()),
    "account.me": async () => {
      const user = await userRepository.getCurrentUser(c.env, userId());
      if (!user) return rpcError("NOT_FOUND", "User not found");
      return user;
    },
    "account.searchApiKeyStatus": async () => {
      const has = await credentials.status();
      if (has === null) return rpcError("NOT_FOUND", "User not found");
      return { has_api_key: has };
    },
    "account.youtubeImportStatus": async () => {
      const status = await youtubeImportStatus(c.env, userId());
      return status.funding === "user"
        ? status
        : { funding: "operator", used: status.used, limit: status.limit, period_start: status.periodStart };
    },
    "account.saveSearchApiKey": async ({ apiKey }) => {
      const ok = await credentials.save(apiKey);
      if (!ok) return rpcError("NOT_FOUND", "User not found");
      return { success: true };
    },
    "account.deleteSearchApiKey": async () => {
      const ok = await credentials.remove();
      if (!ok) return rpcError("NOT_FOUND", "User not found");
      return { success: true };
    },
  };
}

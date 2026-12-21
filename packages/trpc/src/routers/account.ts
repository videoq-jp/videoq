import { protectedProcedure, t } from "../init";
import { accountInputSchemas } from "../inputs/account";
import { publicCoursesInputSchemas } from "../inputs/public-courses";
import { outputSchemas } from "../outputs";

export const accountRouter = t.router({
  integrationApiKeys: protectedProcedure
    .output(outputSchemas["account.integrationApiKeys"])
    .query(({ ctx }) => ctx.call("account.integrationApiKeys", undefined)),
  connectedApps: protectedProcedure
    .output(outputSchemas["account.connectedApps"])
    .query(({ ctx }) => ctx.call("account.connectedApps", undefined)),
  me: protectedProcedure
    .output(outputSchemas["account.me"])
    .query(({ ctx }) => ctx.call("account.me", undefined)),
  searchApiKeyStatus: protectedProcedure
    .output(outputSchemas["account.searchApiKeyStatus"])
    .query(({ ctx }) => ctx.call("account.searchApiKeyStatus", undefined)),
  youtubeImportStatus: protectedProcedure
    .output(outputSchemas["account.youtubeImportStatus"])
    .query(({ ctx }) => ctx.call("account.youtubeImportStatus", undefined)),
  youtubeChannels: protectedProcedure
    .output(outputSchemas["account.youtubeChannels"])
    .query(({ ctx }) => ctx.call("account.youtubeChannels", undefined)),
  removeYoutubeChannel: protectedProcedure
    .input(publicCoursesInputSchemas["account.removeYoutubeChannel"])
    .output(outputSchemas["account.removeYoutubeChannel"])
    .mutation(({ ctx, input }) => ctx.call("account.removeYoutubeChannel", input)),
  optOutYoutubeChannel: protectedProcedure
    .input(publicCoursesInputSchemas["account.optOutYoutubeChannel"])
    .output(outputSchemas["account.optOutYoutubeChannel"])
    .mutation(({ ctx, input }) => ctx.call("account.optOutYoutubeChannel", input)),
  saveSearchApiKey: protectedProcedure
    .input(accountInputSchemas["account.saveSearchApiKey"])
    .output(outputSchemas["account.saveSearchApiKey"])
    .mutation(({ ctx, input }) => ctx.call("account.saveSearchApiKey", input)),
  deleteSearchApiKey: protectedProcedure
    .output(outputSchemas["account.deleteSearchApiKey"])
    .mutation(({ ctx }) => ctx.call("account.deleteSearchApiKey", undefined)),
});

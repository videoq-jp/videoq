import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ErrorCode, McpError, RequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { commonSkillContent, commonSkillEntry } from './common-skill.generated';

export const COMMON_SKILL_INSTRUCTIONS = `Before choosing an implementation approach for a feature, bug fix, or refactor, consult ${commonSkillEntry.uri} from this VideoQ server. Skip wording-only changes and mechanical formatting. Use the host's skill loading mechanism when available; reading a resource alone does not activate a skill.`;
const cache = { resultType: 'complete' as const, ttlMs: 0, cacheScope: 'private' as const };
const listSchema = RequestSchema.extend({
  method: z.literal('skills/list'),
  params: z.object({ cursor: z.string().optional() }).passthrough().optional(),
});
const getSchema = RequestSchema.extend({
  method: z.literal('skills/get'),
  params: z.object({ uri: z.string() }).passthrough(),
});

/** Static workflow only; never queries generated course skills or exposes course data. */
export function registerCommonSkill(server: McpServer) {
  server.registerResource(commonSkillEntry.frontmatter.name, commonSkillEntry.uri, {
    description: commonSkillEntry.frontmatter.description,
    mimeType: 'text/markdown',
  }, () => ({
    ...cache,
    contents: [{ uri: commonSkillEntry.uri, mimeType: 'text/markdown', text: commonSkillContent }],
  }));
  server.server.setRequestHandler(listSchema, request => {
    if (request.params?.cursor !== undefined) throw new McpError(ErrorCode.InvalidParams, 'Unknown skill cursor');
    return { ...cache, skills: [commonSkillEntry] };
  });
  server.server.setRequestHandler(getSchema, request => {
    if (request.params.uri !== commonSkillEntry.uri) throw new McpError(ErrorCode.InvalidParams, 'Unknown skill URI');
    return { ...cache, skill: commonSkillEntry };
  });
}

---
title: Use VideoQ knowledge during implementation
description: A shared development workflow delivered with the VideoQ MCP server.
---

# Use VideoQ knowledge during implementation

VideoQ serves one maintained workflow skill, `videoq-informed-development`, from the same authenticated `/api/mcp` endpoint as its evidence tools. Course knowledge stays in VideoQ and is retrieved during the implementation task. Generated course skills and their publication settings are not required.

The skill applies after code investigation and before deciding an approach for a feature, bug fix, or refactor. Wording-only edits and mechanical formatting are excluded. It guides course discovery, subtitle search, verification of surrounding explanation, optional visual inspection, and application to implementation and tests. It stops when relevant questions have been answered or refinement provides no new evidence.

## Protocol and content

The implementation targets the Beta Skills extension at [ext-skills commit c040fe23ec084fbb540390f994a50c8c75e72f7b](https://github.com/modelcontextprotocol/ext-skills/blob/c040fe23ec084fbb540390f994a50c8c75e72f7b/specification/beta/skills.mdx), checked on 2026-12-06, against base protocol `2026-07-28`.

- `server/discover` advertises `resources` and `io.modelcontextprotocol/skills`.
- `skills/list` and `skills/get` return the same frontmatter and complete SHA-256/byte-size manifest.
- `resources/read` serves `skill://videoq-informed-development/SKILL.md`.
- Cache hints are private with a zero TTL. Clients must refresh metadata and verify returned bytes; updates can require renewed host approval. Previously loaded content cannot be recalled.
- Every request uses the existing MCP authentication and read scope. Course retrieval retains the existing course-level authorization. The shared skill contains no private course data.

The installed TypeScript SDK 1.32.2 and Hono transport 0.3.5 use the legacy initialization protocol. A separate per-request HTTP binding handles the modern version, invokes the same request-scoped handlers through an internal SDK client, and retains the legacy path for existing clients. It does not change protocol headers to make an old transport appear modern. The modern binding supports JSON responses, tools, resources, skill discovery, and ping; optional resource directory reads are not advertised.

## Setup and activation

Connect the client to the existing VideoQ endpoint using a read-only integration key or OAuth read scope, as described in [the Codex MCP guide](codex-mcp.md). Enable remote skill discovery and approve the skill through the host's skill loading mechanism where supported. Fetching Markdown through an ordinary resource reader alone is not native activation.

To make the timing consistent across a team, add the following shared instruction using the client's supported project or organization configuration:

> For feature implementation, bug fixes, and refactoring, after inspecting the code and before deciding the implementation approach, load the `videoq-informed-development` skill from the VideoQ MCP server and check relevant VideoQ knowledge. Skip wording-only edits and mechanical formatting. Reuse evidence already retrieved for the same question. If native remote skill loading is unavailable, read `skill://videoq-informed-development/SKILL.md` through the MCP resource reader and follow it as ordinary workflow instructions; do not claim native activation.

The server never writes the user's project instructions or client settings. The skill is a common reference workflow; it does not force identical decisions or code across clients. Clients without native remote skill loading may explicitly read the resource and follow its workflow as ordinary instructions, but that is a compatibility procedure, not native Skills extension activation.

## Verified client configuration

Codex CLI **0.174.0** was exercised with the modern protocol feature enabled in a disposable configuration:

```toml
[features]
mcp_2026_07_28 = true

[mcp_servers.videoq]
url = "https://videoq.jp/api/mcp"
env_http_headers = { "X-API-Key" = "VIDEOQ_API_KEY" }
required = true
tool_timeout_sec = 180
default_tools_approval_mode = "writes"
```

The modern-protocol feature is under development in this CLI version. The `writes` approval mode prompts for tools that are not marked read-only; use a read-only integration key for the research workflow. Add the shared project instruction above once. In this tested version, native remote Skill loading was unavailable: discovery and resource reads worked, and the compatibility workflow ran before code changes. Claude Code **2.1.332** was also checked for discovery: it could list and read the resource, but did not expose the skill in its native Skill tool. Neither observation proves native remote Skill activation. Recheck host support before choosing a native-only deployment.

Browser clients sending an Origin header must use the API origin or an origin explicitly listed in `CORS_ALLOW_ORIGIN`. The modern binding validates this before invoking handlers.

## Maintaining the skill

Edit `apps/api/skills/videoq-informed-development/SKILL.md`, then run from the repository root:

```sh
node apps/api/scripts/build-common-skill.mjs
node apps/api/scripts/build-common-skill.mjs --check
npm run test:unit --workspace @videoq/api -- test/common-skill-bundle.test.ts test/mcp.test.ts
```

The generated TypeScript artifact packages the exact Markdown bytes for both Worker and Node runtimes without runtime filesystem access. The bundle contract test fails when it is stale. Change the frontmatter version when updating the workflow; manifests also identify changes by content digest.

## Verification status

Automated HTTP tests cover authenticated discovery and reads, matching digests and byte sizes, private cache behavior, unknown URIs and cursors, modern routing-header validation, origin rejection, and OAuth write scope enforcement. These are protocol checks, not evidence of automatic skill selection or improved implementation quality.

Client activation, repeated selection behavior, and implementation-task comparisons must be recorded separately with client version, flags/configuration, skill digest, prompts, execution traces, implementation/test results, elapsed time, and available usage/cost data. Use equivalent tasks with and without the skill, including relevant knowledge, empty results, conflicting assumptions, service failures, and wording-only edits. Synthetic course evidence must be labeled as synthetic and must not be presented as a production-course evaluation.

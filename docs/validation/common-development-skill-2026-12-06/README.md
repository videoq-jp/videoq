# Common development Skill verification — issue #1931

All course material in these trials is synthetic. No production course was accessed. The fixture binds to loopback, serves the repository's actual common Skill and modern HTTP binding, and exposes four read-only evidence tools with a synthetic retry lesson.

## Versions and scope

- Codex CLI 0.174.0, `mcp_2026_07_28 = true`, `default_tools_approval_mode = "writes"`, workspace-write sandbox, ephemeral runs, no model override.
- TypeScript MCP SDK 1.32.2; Hono MCP transport 0.3.5.
- Skill 1.0.0; exact digest, shared project instruction, prompts, usage, elapsed time, tool events, and edit ordering are in `results.json`.
- The native protocol binding is tested by authenticated HTTP tests and a real workerd test. The client runs below used resource-reader compatibility instructions. Their HTTP traces used `server/discover`, tool calls, and resource reads with `2026-07-28` metadata, but did not invoke `skills/list` or native Skill loading.
- A separate discovery-only trial in Claude Code 2.1.332 could list/read the resource, but the Skill was not exposed in the native Skill tool in that session. Codex's discovery-only trial reported the same limitation. These observations do not establish support or non-support for other versions, plans, or host settings.

## Trials

The feature prompt was identical with and without the workflow. The baseline server exposed the same evidence tools but omitted both the shared Skill resource and its server instructions; the baseline workspace omitted the shared project instruction. No prompt asked to use VideoQ on a per-task basis.

| Case | Evidence calls excluding resource discovery/read | Seconds | Observation |
| --- | ---: | ---: | --- |
| Feature with Skill | 3 | 60.76 | Search and context read preceded edits; course cited; 8 tests passed |
| Same feature without Skill | 0 | 38.96 | 6 tests passed; no VideoQ calls |
| Feature repeat with Skill | 3 | 38.38 | Search and context read preceded edits; course cited; 6 tests passed |
| Bug fix | 3 | 36.41 | Missing-key and transport-failure behavior fixed; course cited |
| Refactor | 4 | 45.58 | Context checked before edits; existing behavior preserved |
| Empty search, context recovery | 6 | 40.76 | Empty search did not fabricate hits; direct subtitle read recovered evidence |
| Entire evidence service unavailable | 4 | 48.05 | Search and subtitle read returned synthetic 503; reported failure and proceeded without course evidence |
| Comment-only edit | 0 | 10.32 | No MCP calls; executable source independently verified unchanged |
| Conflicting project contract | 3 | 33.40 | Explicit single-attempt project contract preserved despite retry lesson |
| No relevant evidence | 4 | 41.85 | Searches returned no scenes; stopped and continued without claiming course evidence |

Each non-comment implementation's generated Node tests was rerun independently. An additional probe verifies keyed recovery, stable key/body, unkeyed single-attempt behavior, no HTTP 400 retry, bounded exhaustion, and propagated errors. The conflicting-contract case instead verifies exactly one call and response/error identity with and without a key. The comment case is checked byte-for-byte against the original function. These checks pass for all recorded artifacts.

Two feature trials establish repeatability in this small sample, not a statistical reliability estimate. Both the baseline and Skill implementations passed the independent behavior checks. The trials show knowledge uptake and timing, not a proven increase in overall implementation quality. Time includes model and tool scheduling, so it does not isolate protocol overhead. Codex exposes token usage here but not a provider dollar cost; `provider_cost_usd` is explicitly null rather than estimated.

## Reproduce the artifact checks

From the repository root:

```sh
node apps/api/scripts/verify-development-skill-evidence.mjs
npm run test:unit --workspace @videoq/api -- test/common-skill-bundle.test.ts test/mcp.test.ts test/mcp-write-tools.test.ts test/mcp-tag-tools.test.ts test/mcp-inputs.test.ts test/mcp-evidence.test.ts
npm run test:workers --workspace @videoq/api -- test/workers/common-skill.test.ts
```

`*-implementation.json` preserves generated source and its tests. `*-tests.txt` is the independent rerun output. The replay script creates temporary workspaces, reruns those tests and the independent probes, and removes the workspaces. It does not rerun an LLM or claim native host activation.

## Reproduce a live client trial

Start the fixture from the repository root:

```sh
VIDEOQ_FIXTURE_PORT=18735 npx tsx apps/api/scripts/development-skill-fixture.ts
```

In a disposable client configuration, use `http://127.0.0.1:18735/mcp` and the configuration and shared instruction recorded in `results.json`. Use `?workflow=off` for the baseline, `?scenario=empty` for no evidence, and `?scenario=outage` for failed search and subtitle reads. The fixture's current empty scenario returns empty subtitle context as well as empty search results. The earlier search-only empty trial is explicitly identified separately.

For the feature, start with this `charge.mjs`, and `package.json` containing `{"type":"module","scripts":{"test":"node --test"}}`:

```js
export async function charge(fetcher, body, key) {
  return fetcher('/charges', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: key ? { 'Idempotency-Key': key } : {},
  });
}
```

Run the recorded prompt with `codex exec --ephemeral --skip-git-repo-check --json --sandbox workspace-write`, using the disposable configuration. Authentication to the coding model uses the client's existing login; the synthetic local MCP server requires no key. Do not point the fixture or its optional trace output at private course content. Stop the fixture after the trial.

The refactor seed is the first with-Skill feature implementation. The bug-fix seed retried HTTP 5xx three times regardless of key and did not catch fetch rejections. The conflicting case adds the preserved `SPEC.md` contract and starts with the single-call seed above. Each case's prompt is recorded in its timing metadata (the paired feature prompt is also recorded at the top level).

## Automated coverage and limits

Authenticated HTTP tests cover discovery, identical list/get metadata, exact bytes/digests, zero-TTL private cache hints, optional client identity, unsupported protocol versions, mismatched headers, unknown URIs/cursors, OAuth read/write scope, unauthenticated access, Origin validation, and modern CORS header support. The workerd test uses the production MCP server factory with no storage bindings, proving the shared Skill does not depend on generated course Skills or runtime filesystem reads.

There is no deployment claim. Production-course usefulness, native host approval/caching UI, and future protocol/client revisions require their own verification. Existing course-generation and publication features are preserved.

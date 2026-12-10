/**
 * Runs a private evidence-tool evaluation manifest against a VideoQ MCP
 * endpoint and writes a score report. See docs/operations/evidence-evaluation.md.
 *
 *   read -r -s -p "VideoQ API key: " VIDEOQ_API_KEY; export VIDEOQ_API_KEY
 *   npx tsx scripts/evaluate-evidence.ts <private-manifest.json> <report.json> [--dry-run]
 *
 * Every search and image inspection consumes the course owner's AI quota and
 * the account's evidence rate limit. Cases run sequentially, once each, with
 * no automatic retry; a rate-limited case is recorded as an error.
 */
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  evaluationManifestSchema, scoreAbsent, scoreSearch, scoreVisualNumbers, summarizeEvaluation,
  type CaseScore, type EvaluationCase,
} from "../src/features/evidence/evidence-evaluation";

const [manifestPath, reportPath, flag] = process.argv.slice(2);
if (!manifestPath || !reportPath || (flag !== undefined && flag !== "--dry-run")) {
  throw new Error("Usage: tsx scripts/evaluate-evidence.ts <manifest.json> <report.json> [--dry-run]");
}
const manifest = evaluationManifestSchema.parse(JSON.parse(await readFile(resolve(manifestPath), "utf8")));
const paidCalls = manifest.cases.length;
console.log(`Cases: ${manifest.cases.length} (${paidCalls} paid tool calls, each consuming one AI quota unit).`);
if (flag === "--dry-run") process.exit(0);

const apiKey = process.env.VIDEOQ_API_KEY;
if (!apiKey) throw new Error("Set VIDEOQ_API_KEY in the environment; never pass it as an argument.");
const endpoint = new URL(process.env.VIDEOQ_MCP_URL ?? "https://videoq.jp/api/mcp");

const client = new Client({ name: "videoq-evidence-evaluation", version: "1" });
await client.connect(new StreamableHTTPClientTransport(endpoint, { requestInit: { headers: { "X-API-Key": apiKey } } }));

async function call(name: string, args: Record<string, unknown>) {
  const response = await client.callTool({ name, arguments: args }, undefined, { timeout: 180_000 });
  if (response.isError) throw new Error(`${name} returned a tool error`);
  const structured = response.structuredContent as { result?: unknown } | undefined;
  const result = structured?.result;
  if (result && typeof result === "object" && "status" in result && (result.status === "rate_limited" || result.status === "quota_exceeded")) {
    throw new Error(`${name}: ${String(result.status)}`);
  }
  return result as never;
}

async function run(item: EvaluationCase): Promise<CaseScore> {
  switch (item.kind) {
    case "search":
      return scoreSearch(item, await call("search_scenes", { course_id: item.course_id, query: item.query, video_ids: item.video_ids, max_results: 10 }));
    case "absent":
      return scoreAbsent(item, await call("search_scenes", { course_id: item.course_id, query: item.query, video_ids: null, max_results: 10 }));
    case "visual_numbers":
      return scoreVisualNumbers(item, await call(item.tool, {
        course_id: item.course_id, video_id: item.video_id, start_seconds: item.start_seconds, end_seconds: item.end_seconds, query: item.query,
      }));
  }
}

const scores: CaseScore[] = [];
try {
  for (const item of manifest.cases) {
    try { scores.push(await run(item)); }
    catch (error) {
      // Keep messages generic: tool errors may echo private request details.
      scores.push({ id: item.id, kind: item.kind, tags: item.tags, error: error instanceof Error ? error.message.slice(0, 80) : "failed" });
    }
    console.log(`${scores.length}/${manifest.cases.length} ${item.id}`);
  }
} finally {
  await client.close();
}
const report = { version: 1, endpoint: endpoint.origin, ran_at: new Date().toISOString(), summary: summarizeEvaluation(scores), cases: scores };
await writeFile(resolve(reportPath), `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
console.log(JSON.stringify(report.summary, null, 2));

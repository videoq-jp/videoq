import { describe, expect, it } from "vitest";
import { verifyWorkerRequest, workerSecrets } from "../src/features/worker-internal/routes";

const current = "current-worker-secret-0123456789abcdef";
const previous = "previous-worker-secret-0123456789abcdef";
const body = '{"jobId":"j"}';
const now = 1_800_000_000_000;

async function signed(secret: string): Promise<Request> {
  const timestamp = String(Math.floor(now / 1000));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const message = `videoq-worker-v1\n${timestamp}\nPOST\nhttps://api.example.test\n/internal/worker/jobs/claim\n${body}`;
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  const signature = Array.from(mac, b => b.toString(16).padStart(2, "0")).join("");
  return new Request("https://api.example.test/internal/worker/jobs/claim", {
    method: "POST",
    headers: { "x-videoq-worker-timestamp": timestamp, "x-videoq-worker-signature": signature },
  });
}

const both = workerSecrets({ WORKER_INTERNAL_API_SECRET: current, WORKER_INTERNAL_API_SECRET_PREVIOUS: previous });

describe("worker internal secret rotation", () => {
  it("accepts the current key with or without a previous key", async () => {
    expect(await verifyWorkerRequest(await signed(current), workerSecrets({ WORKER_INTERNAL_API_SECRET: current }), body, now)).toBe(true);
    expect(await verifyWorkerRequest(await signed(current), both, body, now)).toBe(true);
    expect(await verifyWorkerRequest(await signed(current), current, body, now)).toBe(true);
  });

  it("accepts the previous key only while it is configured", async () => {
    expect(await verifyWorkerRequest(await signed(previous), both, body, now)).toBe(true);
    expect(await verifyWorkerRequest(await signed(previous), workerSecrets({ WORKER_INTERNAL_API_SECRET: current }), body, now)).toBe(false);
  });

  it("ignores keys shorter than 32 bytes and rejects unknown keys", async () => {
    const short = "too-short";
    expect(await verifyWorkerRequest(await signed(short), workerSecrets({ WORKER_INTERNAL_API_SECRET: current, WORKER_INTERNAL_API_SECRET_PREVIOUS: short }), body, now)).toBe(false);
    expect(await verifyWorkerRequest(await signed("unrelated-worker-secret-0123456789abcdef"), both, body, now)).toBe(false);
    expect(await verifyWorkerRequest(await signed(current), workerSecrets({}), body, now)).toBe(false);
  });
});

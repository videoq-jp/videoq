import { Agent, fetch as nodeFetch } from "undici";

/** A Node-only transport; the caller's signal and the configured ceiling bound
 * headers AND streaming bodies instead of Undici's implicit 300-second timers.
 */
export function createNodeLlmTransport(timeoutMs: number) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 900_000) {
    throw new Error("Invalid Node inference transport deadline");
  }
  const dispatcher = new Agent({ headersTimeout: 0, bodyTimeout: 0 });
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const deadline = AbortSignal.timeout(timeoutMs);
    const response = await nodeFetch(input as Parameters<typeof nodeFetch>[0], {
      ...init as Parameters<typeof nodeFetch>[1],
      dispatcher,
      signal: caller ? AbortSignal.any([caller, deadline]) : deadline,
    });
    return response as unknown as Response;
  };
  return { fetch, close: () => dispatcher.close() };
}

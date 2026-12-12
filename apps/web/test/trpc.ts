import { TRPCError, type inferRouterInputs, type inferRouterOutputs } from '@trpc/server';
import { getHTTPStatusCodeFromError } from '@trpc/server/http';
import { TRPC_ERROR_CODES_BY_KEY } from '@trpc/server/rpc';
import type { AppRouter } from '@videoq/trpc';
import { vi } from 'vitest';

/** Procedure paths, inputs and outputs inferred from the real router contract. */
export type TrpcInputs = inferRouterInputs<AppRouter>;
export type TrpcOutputs = inferRouterOutputs<AppRouter>;
export type TrpcProcedurePath = {
  [R in keyof TrpcInputs]: `${R & string}.${keyof TrpcInputs[R] & string}`
}[keyof TrpcInputs];
type AtPath<T, P extends string> = P extends `${infer R}.${infer K}`
  ? R extends keyof T ? K extends keyof T[R] ? T[R][K] : never : never : never;
type RawInput<P extends TrpcProcedurePath> = AtPath<TrpcInputs, P>;
/** An optional procedure input arrives as undefined when the client omits it. */
export type TrpcInput<P extends TrpcProcedurePath> = void extends RawInput<P>
  ? Exclude<RawInput<P>, void> | undefined
  : RawInput<P>;
export type TrpcOutput<P extends TrpcProcedurePath> = AtPath<TrpcOutputs, P>;

/**
 * A test handler receives the procedure's input and returns its output. Throw a
 * TRPCError to choose the error code; any other thrown value is a 500 like the server.
 */
export type TrpcTestHandler<P extends TrpcProcedurePath> = (
  input: TrpcInput<P>,
) => TrpcOutput<P> | Promise<TrpcOutput<P>>;

/** A vi.fn() whose input and return value are checked against one procedure. */
export function trpcMock<P extends TrpcProcedurePath>(_procedure: P) {
  return vi.fn<TrpcTestHandler<P>>();
}

type AnyHandler =(input: unknown) => unknown;
const handlers = new Map<string, AnyHandler>();

export function setTrpcHandler<P extends TrpcProcedurePath>(procedure: P, handler: TrpcTestHandler<P>): void {
  handlers.set(procedure, handler as AnyHandler);
}

// 'network' sends tRPC requests through global fetch so msw/node can answer them.
let transport: 'handlers' | 'network' = 'handlers';

/** Route this test's tRPC requests to the network (msw/node) instead of __setTrpcHandler. */
export function useNetworkTrpcTransport(): void {
  transport = 'network';
}

export function clearTrpcHandlers(): void {
  handlers.clear();
  transport = 'handlers';
}

const FORWARDED_TRPC_CODES = { CONFLICT: true, TOO_MANY_REQUESTS: true } as const;

function toTRPCError(error: unknown): TRPCError {
  if (error instanceof TRPCError) return error;
  // Handlers may reject with `{ code: 'CONFLICT' }`-style errors (e.g. ApiError) to exercise tRPC error codes.
  const thrownCode = (error as { code?: unknown } | null)?.code;
  const code = typeof thrownCode === 'string' && thrownCode in FORWARDED_TRPC_CODES
    ? thrownCode as TRPCError['code']
    : 'INTERNAL_SERVER_ERROR';
  return new TRPCError({
    code,
    message: error instanceof Error ? error.message : String(error),
    cause: error,
  });
}

/** Build the same error envelope and HTTP status as the tRPC fetch adapter. */
export function trpcErrorBody(error: TRPCError, path: string) {
  const httpStatus = getHTTPStatusCodeFromError(error);
  return {
    status: httpStatus,
    body: {
      error: {
        message: error.message,
        code: TRPC_ERROR_CODES_BY_KEY[error.code],
        data: { code: error.code, httpStatus, path },
      },
    },
  };
}

/** Resolve a (possibly batched) tRPC HTTP request against the registered handlers. */
export async function resolveTrpcRequest(
  paths: string[],
  batched: boolean,
  input: unknown,
): Promise<Response> {
  const results = await Promise.all(paths.map(async (path, index) => {
    const handler = handlers.get(path);
    if (!handler) {
      return trpcErrorBody(new TRPCError({
        code: 'NOT_FOUND',
        message: `No tRPC test handler registered for ${path}`,
      }), path);
    }
    const raw = batched
      ? (input as Record<string, unknown> | null)?.[String(index)]
      : input;
    try {
      return { status: 200, body: { result: { data: await handler(raw) } } };
    } catch (error) {
      return trpcErrorBody(toTRPCError(error), path);
    }
  }));
  // The fetch adapter uses one shared status, or 207 for mixed batch outcomes.
  const status = results.every((result) => result.status === results[0].status) ? results[0].status : 207;
  const body = batched ? results.map((result) => result.body) : results[0].body;
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Reject like a procedure that threw `new TRPCError({ code })`. */
export function trpcFailure(code: TRPCError['code'], message: string = code): never {
  throw new TRPCError({ code, message });
}

/** A response that never arrives, typed as any procedure output. */
export function pendingResponse<T>(): Promise<T> {
  return new Promise<T>(() => {});
}

/** fetch() replacement for createAppTrpcClient in jsdom unit tests. */
export async function trpcTestFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (transport === 'network') return fetch(input, init);
  const url = new URL(input instanceof Request ? input.url : input.toString(), 'http://localhost');
  const paths = decodeURIComponent(url.pathname.split('/trpc/')[1] ?? '').split(',').filter(Boolean);
  const encoded = init?.method === 'POST'
    ? typeof init.body === 'string' ? init.body : null
    : url.searchParams.get('input');
  const parsed: unknown = encoded ? JSON.parse(encoded) : undefined;
  return resolveTrpcRequest(paths, url.searchParams.get('batch') === '1', parsed);
}

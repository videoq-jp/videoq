import { TRPCClientError } from '@trpc/client';

/** Preserve API admission decisions without serializing upstream errors. */
export async function checkedQuery<T>(query: Promise<T>): Promise<T> {
  try { return await query; }
  catch (error) {
    const data: unknown = error instanceof TRPCClientError ? error.data : undefined;
    const status = data && typeof data === 'object' && 'httpStatus' in data && typeof data.httpStatus === 'number' ? data.httpStatus : 503;
    throw new Response(null, { status: [401, 403, 404, 410].includes(status) ? status : 503 });
  }
}

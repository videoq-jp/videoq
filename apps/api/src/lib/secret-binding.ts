/**
 * A Cloudflare Secrets Store binding. Its value is read asynchronously and is
 * never part of the Worker version (or the Terraform state that uploads it).
 * Declared structurally so Node-only code does not need the Workers types.
 */
export type SecretsStoreValue = { get(): Promise<string> };

/** An optional secret: a string (Node, local `.dev.vars`, legacy Worker secret) or a Secrets Store binding. */
export type OptionalSecret = string | SecretsStoreValue | undefined;

/**
 * Resolves an optional secret without ever throwing. A missing binding, a
 * deleted Secrets Store secret, a scope or permission error, or an empty value
 * all mean "not configured", so callers keep their key-less behaviour.
 */
export async function readOptionalSecret(value: OptionalSecret): Promise<string | undefined> {
  if (typeof value === "string") return value.trim() || undefined;
  if (!value || typeof value.get !== "function") return undefined;
  try {
    const resolved = await value.get();
    return typeof resolved === "string" ? resolved.trim() || undefined : undefined;
  } catch {
    // The error may describe the store or secret; it is deliberately not logged.
    return undefined;
  }
}

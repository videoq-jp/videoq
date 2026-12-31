/** Workers deliver decoded header values; Node's Headers rejects non-ASCII. */
export function headers(values: Record<string, string>): { get(name: string): string | null } {
  const map = new Map(Object.entries(values).map(([k, v]) => [k.toLowerCase(), v]));
  return { get: name => map.get(name.toLowerCase()) ?? null };
}

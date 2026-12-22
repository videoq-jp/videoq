/** URL resource IDs must be decimal integers represented without precision loss. */
export function parseResourceId(value: string | undefined): number | null {
  if (!value || !/^[0-9]+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

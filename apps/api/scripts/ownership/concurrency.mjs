/** Run `task` over `items` with at most `limit` in flight; resolves after all settle, rethrowing the first error. */
export async function mapWithConcurrency(items, limit, task) {
  let next = 0, failure;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try { await task(items[index], index); } catch (error) { failure ??= { error }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  if (failure) throw failure.error;
}

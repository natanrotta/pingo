/** Page by line, never by offset: successful asks may disappear as we scan.
 * Finish both scans before surfacing a queue outage to the scheduler. */
export async function recoverBoth(first: Promise<void>, second: Promise<void>) {
  for (const result of await Promise.allSettled([first, second])) {
    if (result.status === "rejected") throw result.reason;
  }
}

export async function recoverPages<T>(
  limit: number,
  read: (after?: T) => Promise<T[]>,
  ask: (item: T) => Promise<void>,
  concurrency: 1 | 4 = 4,
) {
  let after: T | undefined;
  let failure: PromiseRejectedResult | undefined;
  for (;;) {
    const page = await read(after);
    for (let i = 0; i < page.length; i += concurrency) {
      const results = await Promise.allSettled(
        page.slice(i, i + concurrency).map(async (item) => ask(item)),
      );
      failure ??= results.find((result) => result.status === "rejected");
    }
    if (page.length < limit) break;
    after = page.at(-1);
  }
  if (failure) throw failure.reason;
}

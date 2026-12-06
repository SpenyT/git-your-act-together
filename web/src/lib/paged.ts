/** Rows per request. Well under PostgREST's cap of 1000 (max_rows), so a big table never comes as one payload. */
export const BATCH = 250;

type Page<T, E> = { data: T[] | null; error: E | null; count: number | null };

/**
 * Every row of a query, in batches of `BATCH`: the first asks for the total too, then the rest are fetched side
 * by side. Two round trips for any size; a small table takes one request. `page(from, to, count)` is the query
 * with `.range(from, to)` (and an exact count when `count`); it must be ordered so batches don't overlap.
 */
export async function paged<T, E>(page: (from: number, to: number, count: boolean) => PromiseLike<Page<T, E>>): Promise<{ data: T[]; error: E | null }> {
	const first = await page(0, BATCH - 1, true);
	const rest = [];
	for (let from = BATCH; from < (first.count ?? 0); from += BATCH) rest.push(page(from, from + BATCH - 1, false));
	const pages = [first, ...(await Promise.all(rest))];
	// rows added after the count: read on until a batch comes back short
	let last = pages.at(-1)!;
	while (!last.error && last.data?.length === BATCH) {
		last = await page(pages.length * BATCH, (pages.length + 1) * BATCH - 1, false);
		pages.push(last);
	}
	const error = pages.find((p) => p.error)?.error ?? null;
	return { data: error ? [] : pages.flatMap((p) => p.data ?? []), error };
}

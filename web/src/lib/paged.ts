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
	if (first.error) return { data: [], error: first.error };
	const data = [...(first.data ?? [])];
	if (data.length < BATCH) return { data, error: null };

	const starts = [];
	for (let from = BATCH; from < (first.count ?? 0); from += BATCH) starts.push(from);
	let last = data.length;
	for (const r of await Promise.all(starts.map((from) => page(from, from + BATCH - 1, false)))) {
		if (r.error) return { data, error: r.error };
		for (const row of r.data ?? []) data.push(row);
		last = r.data?.length ?? 0;
	}
	// rows added after the count: read on until a batch comes back short
	for (let from = BATCH * (starts.length + 1); last === BATCH; from += BATCH) {
		const r = await page(from, from + BATCH - 1, false);
		if (r.error) return { data, error: r.error };
		for (const row of r.data ?? []) data.push(row);
		last = r.data?.length ?? 0;
	}
	return { data, error: null };
}

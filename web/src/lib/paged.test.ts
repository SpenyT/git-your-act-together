import { describe, expect, it } from 'vitest';
import { BATCH, paged } from './paged.js';

/** A table behind PostgREST: a range of rows, and the total when asked for it. */
function table(n: number) {
	const rows = Array.from({ length: n }, (_, i) => ({ id: i }));
	const calls: { from: number; to: number; count: boolean }[] = [];
	let inFlight = 0;
	let most = 0;
	const page = async (from: number, to: number, count: boolean) => {
		calls.push({ from, to, count });
		most = Math.max(most, ++inFlight);
		await new Promise((r) => setTimeout(r));
		inFlight--;
		return { data: rows.slice(from, to + 1), error: null, count: count ? rows.length : null };
	};
	return { rows, calls, page, most: () => most };
}

describe('paged', () => {
	it('reads 1200 rows in batches, never all at once', async () => {
		const t = table(1200);
		const r = await paged(t.page);
		expect(r.data).toEqual(t.rows);
		expect(t.calls.every((c) => c.to - c.from + 1 <= BATCH)).toBe(true);
		expect(t.calls).toHaveLength(Math.ceil(1200 / BATCH));
	});

	it('asks for the total once, then fetches the other batches side by side', async () => {
		const t = table(1200);
		await paged(t.page);
		expect(t.calls.filter((c) => c.count)).toEqual([t.calls[0]]);
		expect(t.most()).toBe(Math.ceil(1200 / BATCH) - 1);
	});

	it('takes one request for a small table', async () => {
		const t = table(30);
		expect((await paged(t.page)).data).toHaveLength(30);
		expect(t.calls).toHaveLength(1);
	});

	it('keeps reading when rows were added after the count', async () => {
		const t = table(600);
		const r = await paged((from, to, count) => t.page(from, to, count).then((p) => (count ? { ...p, count: 300 } : p)));
		expect(r.data).toEqual(t.rows);
	});

	it('stops at an error and returns it', async () => {
		const err = { message: 'boom' };
		expect((await paged(async () => ({ data: null, error: err, count: null }))).error).toBe(err);
	});
});

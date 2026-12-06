// Pure rules behind the Timeline's drags: what folds where, where a waiting route may start, how hard an elastic pulls.

/**
 * The day offsets whose sessions move when the node on `from` is dragged to `to`.
 * An end node pulled inward takes every session it passes (they fold onto its new day, the squeeze);
 * any other drag moves just that node.
 */
export function squeeze(days: number[], from: number, to: number): number[] {
	const lo = Math.min(...days);
	const hi = Math.max(...days);
	if (days.length > 1 && from === lo && to > from) return days.filter((d) => d >= from && d <= to).sort((a, b) => a - b);
	if (days.length > 1 && from === hi && to < from) return days.filter((d) => d <= from && d >= to).sort((a, b) => b - a);
	return [from];
}

/** What the wait chip adds after the first name: the others, as "+N", never more than +9. */
export const moreWaits = (count: number): string => (count > 1 ? `+${Math.min(count - 1, 9)}` : '');

/**
 * The order rows keep after a change, until a re-sort: the held ids in their old order (those gone dropped), and
 * each new one just after the id it follows in the fresh order (first if nothing comes before it).
 */
export function holdOrder(held: string[], fresh: string[]): string[] {
	const now = new Set(fresh);
	const out = held.filter((id) => now.has(id));
	const known = new Set(out);
	fresh.forEach((id, i) => {
		if (known.has(id)) return;
		const before = fresh.slice(0, i).findLast((p) => known.has(p));
		out.splice(before === undefined ? 0 : out.indexOf(before) + 1, 0, id);
		known.add(id);
	});
	return out;
}

/** The last day a route's open blockers occupy: -1 when nothing holds it up. */
export const waitEnd = (blockerEnds: number[]): number => (blockerEnds.length ? Math.max(...blockerEnds) : -1);

/** The first day a waiting route may start on: the day after what it waits on ends, and never before today. */
export const firstAllowed = (end: number): number => Math.max(0, end + 1);

/**
 * How far an elastic has stretched when pulled `over` pixels past its limit: it follows the pointer
 * less and less (the slope falls), and never gets as far as `max`. `k` sets how soon it tightens.
 */
export const elastic = (over: number, max: number, k: number): number => (over <= 0 ? 0 : max * (1 - 1 / (1 + over / (k * max))));

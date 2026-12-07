/**
 * The Today page as tiles: each card has a width in columns and a height in rows, inside limits that
 * suit what it shows, and a layout is only an ordered list. The browser places the tiles (CSS grid,
 * `dense`), so a saved layout can never overlap or leave a hole, and nothing stores positions.
 *
 * Pure on purpose: no components or messages in here, so it is cheap to load and to test.
 */
export type Device = 'desktop' | 'phone';
export type CardId = 'commit' | 'next' | 'log' | 'ring' | 'streak' | 'timer' | 'today' | 'due' | 'week' | 'track' | 'projects' | 'load' | 'year';
export interface Slot {
	id: CardId;
	w: number;
	h: number;
	/** Taken off the page. It stays in the list so a card added later is not mistaken for this one. */
	off?: boolean;
}
type Range = [min: number, max: number];
export interface Shape {
	w: Range;
	h: Range;
	def: { w: number; h: number };
}

/** In reading order, which is also the default order. */
export const CARD_IDS: CardId[] = ['commit', 'next', 'log', 'ring', 'streak', 'timer', 'today', 'due', 'week', 'track', 'projects', 'load', 'year'];

/** Columns of the grid, and the height of one row and the gap, in px (the page's CSS reads these). */
export const COLUMNS: Record<Device, number> = { desktop: 12, phone: 2 };
export const ROW = 40;
export const GAP = 16;
/**
 * The grid's rows are this tall, so that a tile that has to fit its content (the commit line) can end within
 * a few px of it. A card height of `h` (ROW tall, with GAPs between) is `rowSpan(h)` of these rows, and the
 * tile's own bottom gap is a margin. Whole card heights are the same 56px steps as before.
 */
export const UNIT = 8;
export const rowSpan = (h: number) => (h * (ROW + GAP)) / UNIT;

const S = (w: Range, h: Range, def: { w: number; h: number }): Shape => ({ w, h, def });
const SHAPES: Record<CardId, Record<Device, Shape>> = {
	commit: { desktop: S([6, 12], [2, 2], { w: 7, h: 2 }), phone: S([2, 2], [2, 2], { w: 2, h: 2 }) },
	next: { desktop: S([4, 12], [3, 4], { w: 7, h: 3 }), phone: S([2, 2], [2, 4], { w: 2, h: 3 }) },
	log: { desktop: S([4, 12], [2, 10], { w: 5, h: 3 }), phone: S([2, 2], [2, 10], { w: 2, h: 4 }) },
	// the ring, the streak and the timer are squares by default (3 columns is about 5 rows wide on a desktop)
	ring: { desktop: S([2, 4], [4, 7], { w: 3, h: 5 }), phone: S([1, 2], [3, 6], { w: 1, h: 4 }) },
	streak: { desktop: S([2, 4], [3, 7], { w: 3, h: 5 }), phone: S([1, 2], [3, 6], { w: 1, h: 4 }) },
	timer: { desktop: S([2, 4], [5, 7], { w: 3, h: 5 }), phone: S([1, 2], [3, 6], { w: 1, h: 4 }) },
	due: { desktop: S([3, 6], [4, 6], { w: 5, h: 4 }), phone: S([1, 2], [4, 6], { w: 1, h: 4 }) },
	today: { desktop: S([5, 12], [4, 14], { w: 7, h: 7 }), phone: S([2, 2], [4, 16], { w: 2, h: 8 }) },
	week: { desktop: S([4, 8], [5, 8], { w: 5, h: 5 }), phone: S([2, 2], [5, 10], { w: 2, h: 6 }) },
	track: { desktop: S([5, 12], [4, 16], { w: 5, h: 5 }), phone: S([2, 2], [4, 24], { w: 2, h: 12 }) },
	projects: { desktop: S([3, 12], [2, 8], { w: 5, h: 3 }), phone: S([1, 2], [2, 8], { w: 2, h: 3 }) },
	load: { desktop: S([4, 12], [4, 8], { w: 5, h: 5 }), phone: S([2, 2], [4, 10], { w: 2, h: 5 }) },
	year: { desktop: S([5, 12], [4, 6], { w: 5, h: 4 }), phone: S([2, 2], [4, 6], { w: 2, h: 4 }) }
};

export const shape = (id: CardId, device: Device): Shape => SHAPES[id][device];
const known = (id: unknown): id is CardId => typeof id === 'string' && (CARD_IDS as string[]).includes(id);
const clamp = (n: number, [lo, hi]: Range) => Math.min(hi, Math.max(lo, n));

/** `n` as a whole number inside the range; the fallback if it is not a number at all. */
function fit(n: unknown, range: Range, fallback: number) {
	return typeof n === 'number' && Number.isFinite(n) ? clamp(Math.round(n), range) : fallback;
}
const fresh = (id: CardId, device: Device): Slot => ({ id, ...shape(id, device).def });

/** Off on a fresh page: the page starts as one screen (two stacks of 12 rows), and a card is one click from the layout bar away. */
const OFF_BY_DEFAULT: CardId[] = ['ring', 'streak', 'timer', 'week', 'projects', 'load', 'year'];
export const defaults = (device: Device): Slot[] => CARD_IDS.map((id) => ({ ...fresh(id, device), ...(OFF_BY_DEFAULT.includes(id) && { off: true }) }));
export const reset = defaults;
export const visible = (list: Slot[]) => list.filter((s) => !s.off);

/** What is saved (anything at all: it came from the database), made into a layout that is safe to draw. */
export function resolveLayout(saved: unknown, device: Device): Slot[] {
	if (!Array.isArray(saved) || !saved.length) return defaults(device);
	const out: Slot[] = [];
	for (const s of saved as Partial<Slot>[]) {
		if (!s || !known(s.id) || out.some((o) => o.id === s.id)) continue;
		const sh = shape(s.id, device);
		out.push({ id: s.id, w: fit(s.w, sh.w, sh.def.w), h: fit(s.h, sh.h, sh.def.h), ...(s.off === true && { off: true }) });
	}
	for (const id of CARD_IDS) if (!out.some((o) => o.id === id)) out.push(fresh(id, device));
	return out;
}

/** Put `id` where `target` is; the cards in between shift by one. */
export function move(list: Slot[], id: CardId, target: CardId): Slot[] {
	const from = list.findIndex((s) => s.id === id);
	const to = list.findIndex((s) => s.id === target);
	if (from < 0 || to < 0 || from === to) return list;
	const out = list.slice();
	out.splice(to, 0, out.splice(from, 1)[0]);
	return out;
}

/** One step earlier (-1) or later (+1) among the cards that are shown. */
export function nudge(list: Slot[], id: CardId, by: -1 | 1): Slot[] {
	const shown = visible(list);
	const at = shown.findIndex((s) => s.id === id);
	const other = shown[at + by];
	return at < 0 || !other ? list : move(list, id, other.id);
}

export function resize(list: Slot[], id: CardId, device: Device, w: number, h: number): Slot[] {
	const sh = shape(id, device);
	return list.map((s) => (s.id === id ? { ...s, w: clamp(Math.round(w), sh.w), h: clamp(Math.round(h), sh.h) } : s));
}

export const remove = (list: Slot[], id: CardId): Slot[] => list.map((s) => (s.id === id ? { ...s, off: true } : s));

/** Back on the page at the end, at its usual size. */
export function restore(list: Slot[], id: CardId, device: Device): Slot[] {
	return [...list.filter((s) => s.id !== id), fresh(id, device)];
}

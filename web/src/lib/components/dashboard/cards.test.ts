import { describe, expect, it } from 'vitest';
import { CARD_IDS, COLUMNS, GAP, ROW, UNIT, defaults, move, nudge, remove, resize, resolveLayout, restore, reset, rowSpan, shape, visible, type CardId, type Device, type Slot } from './cards.js';

const ids = (l: Slot[]) => l.map((s) => s.id);

describe('the default layout', () => {
	it('has every card once, inside its own limits, on both devices', () => {
		for (const device of ['desktop', 'phone'] as const) {
			const l = defaults(device);
			expect(ids(l).sort()).toEqual([...CARD_IDS].sort());
			for (const s of l) {
				const sh = shape(s.id, device);
				expect(s.w).toBeGreaterThanOrEqual(sh.w[0]);
				expect(s.w).toBeLessThanOrEqual(sh.w[1]);
				expect(s.h).toBeGreaterThanOrEqual(sh.h[0]);
				expect(s.h).toBeLessThanOrEqual(sh.h[1]);
			}
		}
	});
	it('fills the 12 columns of the desktop grid exactly, in two stacks like the page always was', () => {
		const l = defaults('desktop');
		expect(l.find((s) => s.id === 'commit')!.w + l.find((s) => s.id === 'log')!.w).toBe(12);
		expect(l.find((s) => s.id === 'today')!.w + l.find((s) => s.id === 'track')!.w).toBe(12);
	});
	it('is two stacks of equal height that fit one screen (12 rows), so dense packing leaves no hole', () => {
		const l = visible(defaults('desktop'));
		const h = (ids: CardId[]) => ids.reduce((n, id) => n + l.find((s) => s.id === id)!.h, 0);
		expect(h(['commit', 'next', 'today'])).toBe(12);
		expect(h(['log', 'due', 'track'])).toBe(12);
		expect(l.map((s) => s.id).sort()).toEqual(['commit', 'due', 'log', 'next', 'today', 'track']);
	});
	it('is two columns wide on a phone', () => {
		for (const s of defaults('phone')) expect(s.w).toBeLessThanOrEqual(2);
	});
});

describe('resolveLayout (what was saved, made safe)', () => {
	it('gives the default when nothing usable is saved', () => {
		for (const bad of [null, undefined, 3, 'x', {}, []]) expect(resolveLayout(bad, 'desktop')).toEqual(defaults('desktop'));
	});
	it('drops unknown cards and repeats, and keeps the order that was saved', () => {
		const l = resolveLayout([{ id: 'year', w: 6, h: 3 }, { id: 'nope', w: 4, h: 4 }, { id: 'year', w: 8, h: 3 }, { id: 'today', w: 7, h: 5 }], 'desktop');
		expect(ids(l).slice(0, 2)).toEqual(['year', 'today']);
		expect(l.filter((s) => s.id === 'year')).toHaveLength(1);
		expect(l.find((s) => s.id === 'year')!.w).toBe(6);
	});
	it('puts a card added in a later release at the end at its default size', () => {
		const l = resolveLayout([{ id: 'today', w: 7, h: 5 }], 'desktop');
		expect(l).toHaveLength(CARD_IDS.length);
		expect(l[0].id).toBe('today');
		expect(l.at(-1)!.off).toBeFalsy();
	});
	it('clamps sizes to the card, and ignores junk in them', () => {
		const l = resolveLayout([{ id: 'week', w: 99, h: 0 }, { id: 'commit', w: 'wide', h: 2.7 }], 'desktop');
		const week = l.find((s) => s.id === 'week')!;
		expect(week.w).toBe(shape('week', 'desktop').w[1]);
		expect(week.h).toBe(shape('week', 'desktop').h[0]);
		const commit = l.find((s) => s.id === 'commit')!;
		expect(commit.w).toBe(shape('commit', 'desktop').def.w);
		expect(Number.isInteger(commit.h)).toBe(true);
	});
	it('keeps a removed card removed', () => {
		const l = resolveLayout([{ id: 'year', w: 6, h: 3, off: true }], 'desktop');
		expect(l.find((s) => s.id === 'year')!.off).toBe(true);
		expect(visible(l).some((s) => s.id === 'year')).toBe(false);
	});
});

describe('changing a layout', () => {
	it('move puts a card where another one is, and shifts the rest', () => {
		const l = defaults('desktop');
		const out = move(l, 'year', 'commit');
		expect(ids(out)[0]).toBe('year');
		expect(ids(out).sort()).toEqual([...CARD_IDS].sort());
		expect(ids(l)).toEqual(ids(defaults('desktop'))); // the original is untouched
	});
	it('nudge steps over what is shown, skipping removed cards, and stops at the ends', () => {
		let l = remove(defaults('desktop'), 'log');
		const first = visible(l)[0].id;
		expect(nudge(l, first, -1)).toEqual(l);
		const second = visible(l)[1].id;
		l = nudge(l, first, +1);
		expect(visible(l)[1].id).toBe(first);
		expect(visible(l)[0].id).toBe(second);
	});
	it('resize clamps to the limits and says whether anything changed', () => {
		const l = defaults('desktop');
		const wide = resize(l, 'week', 'desktop', 99, 99);
		const sh = shape('week', 'desktop');
		expect(wide.find((s) => s.id === 'week')).toMatchObject({ w: sh.w[1], h: sh.h[1] });
		expect(resize(l, 'commit', 'desktop', 7, 9).find((s) => s.id === 'commit')!.h).toBe(shape('commit', 'desktop').h[1]);
	});
	it('remove and restore: restoring brings it back at the end at its default size', () => {
		const l = restore(remove(defaults('desktop'), 'year'), 'year', 'desktop');
		expect(l.at(-1)).toMatchObject({ id: 'year', ...shape('year', 'desktop').def });
		expect(l.at(-1)!.off).toBeFalsy();
	});
	it('the default page is short: the alert, the next things to do and the plan; the extras start off', () => {
		for (const device of ['desktop', 'phone'] as Device[]) {
			const on = visible(defaults(device)).map((s) => s.id);
			expect(on).toEqual(expect.arrayContaining(['commit', 'next', 'today', 'track']));
			for (const extra of ['ring', 'streak', 'timer', 'week', 'projects', 'load', 'year'] as const) expect(on).not.toContain(extra);
		}
	});

	it('reset is the default', () => {
		expect(reset('phone')).toEqual(defaults('phone'));
	});
});

// Everything below is driven by CARD_IDS and the device list, so a card added later (or a layout reused on
// another page) is held to the same rules without writing a new test for it.
const DEVICES: Device[] = ['desktop', 'phone'];

describe('every card shape', () => {
	for (const device of DEVICES) {
		for (const id of CARD_IDS) {
			it(`${id} on ${device}: whole numbers, min <= default <= max, and it fits the grid`, () => {
				const sh = shape(id, device);
				for (const n of [...sh.w, ...sh.h, sh.def.w, sh.def.h]) expect(Number.isInteger(n)).toBe(true);
				expect(sh.w[0]).toBeGreaterThanOrEqual(1);
				expect(sh.h[0]).toBeGreaterThanOrEqual(1);
				expect(sh.w[0]).toBeLessThanOrEqual(sh.def.w);
				expect(sh.def.w).toBeLessThanOrEqual(sh.w[1]);
				expect(sh.h[0]).toBeLessThanOrEqual(sh.def.h);
				expect(sh.def.h).toBeLessThanOrEqual(sh.h[1]);
				expect(sh.w[1]).toBeLessThanOrEqual(COLUMNS[device]);
			});
		}
	}
	it('card ids are unique', () => {
		expect(new Set(CARD_IDS).size).toBe(CARD_IDS.length);
	});
});

// A small seeded generator: the same "random" layouts every run, so a failure can be reproduced.
function rng(seed: number) {
	return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
function junk(r: () => number): unknown {
	const pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];
	const num = () => pick([0, -3, 1, 2, 2.6, 5, 7, 12, 13, 99, 1e9, NaN, Infinity, '4', null, undefined, {}]);
	const slot = () => pick([null, 7, 'x', [], { id: pick([...CARD_IDS, 'nope', 5, null]), w: num(), h: num(), off: pick([true, false, 'yes', undefined]) }]);
	return pick([null, undefined, 4, 'layout', {}, Array.from({ length: Math.floor(r() * 14) }, slot)]);
}

describe('resolveLayout holds up against anything the database might hold', () => {
	it('always gives every card once, inside its limits, and never throws', () => {
		const r = rng(7);
		for (let i = 0; i < 400; i++) {
			const saved = junk(r);
			for (const device of DEVICES) {
				const l = resolveLayout(saved, device);
				expect(ids(l).sort()).toEqual([...CARD_IDS].sort());
				for (const s of l) {
					const sh = shape(s.id, device);
					expect(s.w).toBeGreaterThanOrEqual(sh.w[0]);
					expect(s.w).toBeLessThanOrEqual(sh.w[1]);
					expect(s.h).toBeGreaterThanOrEqual(sh.h[0]);
					expect(s.h).toBeLessThanOrEqual(sh.h[1]);
					expect(Number.isInteger(s.w) && Number.isInteger(s.h)).toBe(true);
				}
			}
		}
	});
	it('is idempotent: resolving a resolved layout changes nothing, also after a JSON round trip', () => {
		const r = rng(11);
		for (let i = 0; i < 200; i++) {
			const once = resolveLayout(junk(r), 'desktop');
			expect(resolveLayout(once, 'desktop')).toEqual(once);
			expect(resolveLayout(JSON.parse(JSON.stringify(once)), 'desktop')).toEqual(once);
		}
	});
	it('a layout saved on one device is clamped, not rejected, on the other', () => {
		const desktopWide = resolveLayout([{ id: 'today', w: 12, h: 14 }], 'phone');
		const today = desktopWide.find((s) => s.id === 'today')!;
		expect(today.w).toBeLessThanOrEqual(COLUMNS.phone);
	});
});

describe('editing keeps a layout valid', () => {
	const start = (d: Device) => defaults(d);
	it('move keeps the same cards, and ignores identical or unknown targets', () => {
		for (const device of DEVICES) {
			for (const a of CARD_IDS) {
				for (const b of CARD_IDS) {
					const l = start(device);
					const out = move(l, a, b);
					expect(ids(out).sort()).toEqual([...CARD_IDS].sort());
					if (a === b) expect(out).toEqual(l);
				}
			}
		}
		expect(move(start('desktop'), 'year', 'nope' as never)).toEqual(start('desktop'));
	});
	it('nudge is a no-op at either end and otherwise swaps with the visible neighbour', () => {
		const l = start('desktop');
		expect(nudge(l, CARD_IDS[0], -1)).toEqual(l);
		expect(nudge(l, CARD_IDS.at(-1)!, 1)).toEqual(l);
		expect(ids(nudge(l, CARD_IDS[0], 1)).slice(0, 2)).toEqual([CARD_IDS[1], CARD_IDS[0]]);
	});
	it('resize stays inside the limits for any request, leaves the other cards alone, and repeating it changes nothing', () => {
		const r = rng(3);
		for (const device of DEVICES) {
			for (const id of CARD_IDS) {
				const l = start(device);
				for (let i = 0; i < 25; i++) {
					const out = resize(l, id, device, (r() - 0.3) * 40, (r() - 0.3) * 40);
					const me = out.find((s) => s.id === id)!;
					const sh = shape(id, device);
					expect(me.w).toBeGreaterThanOrEqual(sh.w[0]);
					expect(me.w).toBeLessThanOrEqual(sh.w[1]);
					expect(me.h).toBeGreaterThanOrEqual(sh.h[0]);
					expect(me.h).toBeLessThanOrEqual(sh.h[1]);
					expect(out.filter((s) => s.id !== id)).toEqual(l.filter((s) => s.id !== id));
					expect(resize(out, id, device, me.w, me.h)).toEqual(out);
				}
			}
		}
	});
	it('removing every card leaves an empty page, and restoring each brings it back once, at the end', () => {
		for (const device of DEVICES) {
			let l = start(device);
			for (const id of CARD_IDS) l = remove(remove(l, id), id); // twice: still just removed
			expect(visible(l)).toEqual([]);
			expect(l).toHaveLength(CARD_IDS.length); // removed cards stay in the list
			for (const id of CARD_IDS) {
				l = restore(l, id, device);
				expect(l.at(-1)).toMatchObject({ id, ...shape(id, device).def });
				expect(l.filter((s) => s.id === id)).toHaveLength(1);
			}
			expect(visible(l)).toHaveLength(CARD_IDS.length);
		}
	});
	it('a removed card survives a save and a reload as removed', () => {
		const saved = JSON.parse(JSON.stringify(remove(start('desktop'), 'year')));
		const back = resolveLayout(saved, 'desktop');
		expect(back.find((s) => s.id === 'year')!.off).toBe(true);
		expect(visible(back).map((s) => s.id)).not.toContain('year');
	});
});

describe('the grid row unit', () => {
	it('divides a card row plus its gap, so every card height is a whole number of grid rows', () => {
		expect((ROW + GAP) % UNIT).toBe(0);
		for (const id of CARD_IDS) for (const device of DEVICES) for (const h of shape(id, device).h) expect(Number.isInteger(rowSpan(h))).toBe(true);
	});
	it('a tile of h card rows is as tall as h rows and the gaps between them', () => {
		for (const h of [1, 2, 5, 14]) expect(rowSpan(h) * UNIT - GAP).toBe(h * ROW + (h - 1) * GAP);
	});
});

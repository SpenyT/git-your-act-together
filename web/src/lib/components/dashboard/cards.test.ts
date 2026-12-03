import { describe, expect, it } from 'vitest';
import { CARD_IDS, defaults, move, nudge, remove, resize, resolveLayout, restore, reset, shape, visible, type Slot } from './cards.js';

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
		expect(l.find((s) => s.id === 'today')!.w + l.find((s) => s.id === 'week')!.w).toBe(12);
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
	it('reset is the default', () => {
		expect(reset('phone')).toEqual(defaults('phone'));
	});
});

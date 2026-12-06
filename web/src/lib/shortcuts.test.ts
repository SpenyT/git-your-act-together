import { describe, expect, it } from 'vitest';
import { GO, goTo } from './shortcuts.js';

describe('shortcuts', () => {
	it('G then a letter goes to a page, in either case', () => {
		expect(goTo('t')).toBe('/timeline');
		expect(goTo('T')).toBe('/timeline');
		expect(goTo('h')).toBe('/');
		expect(goTo('o')).toBe('/organize');
		expect(goTo(',')).toBe('/settings');
		expect(goTo('x')).toBeUndefined();
	});
	it('no two pages share a key', () => {
		expect(new Set(GO.map((g) => g.key)).size).toBe(GO.length);
	});
});

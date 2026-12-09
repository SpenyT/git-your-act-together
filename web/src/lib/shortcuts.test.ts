import { describe, expect, it } from 'vitest';
import { GO, goTo, keyOff, plainKey } from './shortcuts.js';
import { keyPrefs, saveKeyPrefs } from './state/key-prefs.svelte.js';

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
	it('a plain key is one character with no Ctrl, ⌘ or Alt', () => {
		const k = (key: string, mods: Partial<KeyboardEvent> = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...mods });
		expect(plainKey(k('n'))).toBe(true);
		expect(plainKey(k('?'))).toBe(true);
		expect(plainKey(k('N'))).toBe(true); // Shift is not a modifier here: it makes the capital
		expect(plainKey(k('k', { ctrlKey: true }))).toBe(false);
		expect(plainKey(k('k', { metaKey: true }))).toBe(false);
		expect(plainKey(k('p', { altKey: true }))).toBe(false);
		expect(plainKey(k('Escape'))).toBe(false);
		expect(plainKey(k('ArrowDown'))).toBe(false);
	});
	it('turning one-key shortcuts off stops plain keys only', () => {
		const k = (key: string, ctrlKey = false) => ({ key, ctrlKey, metaKey: false, altKey: false });
		expect(keyOff(k('n'))).toBe(false); // on by default
		saveKeyPrefs({ single: false });
		expect(keyOff(k('n'))).toBe(true);
		expect(keyOff(k('k', true))).toBe(false);
		expect(keyOff(k('Escape'))).toBe(false);
		saveKeyPrefs({ single: true });
		expect(keyPrefs.single).toBe(true);
	});
});

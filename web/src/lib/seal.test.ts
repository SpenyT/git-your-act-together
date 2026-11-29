import { expect, test } from 'vitest';
import { importKey, open, seal } from '../../../supabase/functions/fetch-ics/seal.js';

const key = () => importKey(btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))));
const url = 'https://calendar.google.com/calendar/ical/x/private-secret/basic.ics';

test('a sealed calendar address opens only for its owner, under the same key, untampered', async () => {
	const k = await key();
	const sealed = await seal(url, 'user-a', k);
	expect(sealed).toMatch(/^v1\./);
	expect(sealed).not.toContain('private-secret');
	expect(await open(sealed, 'user-a', k)).toBe(url);

	await expect(open(sealed, 'user-b', k)).rejects.toThrow(); // another user's replay
	await expect(open(sealed, 'user-a', await key())).rejects.toThrow(); // another key
	const flipped = sealed.slice(0, -2) + (sealed.at(-2) === 'A' ? 'B' : 'A') + sealed.at(-1);
	await expect(open(flipped, 'user-a', k)).rejects.toThrow(); // tampered
	await expect(importKey('dG9vIHNob3J0')).rejects.toThrow(); // not 32 bytes
});

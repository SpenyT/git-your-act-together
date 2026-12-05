import { expect, test } from 'vitest';
import { rememberApp, takeAppReturn } from './app-return.js';

const fakeStore = () => {
	const m = new Map<string, string>();
	return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

test('an app page comes back once after sign-in, then is gone', () => {
	const s = fakeStore();
	rememberApp('/board', s, 1000);
	expect(takeAppReturn(s, 2000)).toBe('/board');
	expect(takeAppReturn(s, 2000)).toBeNull();
});

test('a page with a query or a sub-path keeps it', () => {
	const s = fakeStore();
	rememberApp('/settings?tab=calendar', s);
	expect(takeAppReturn(s)).toBe('/settings?tab=calendar');
	rememberApp('/study/abc-123', s);
	expect(takeAppReturn(s)).toBe('/study/abc-123');
});

test('anything that is not one of our pages is never stored or returned', () => {
	const s = fakeStore();
	for (const bad of ['/', '/login', '//evil.example', 'https://evil.example/board', '/board@evil.example', '/boardx', '/\\evil.example', '/oauth/consent?authorization_id=x', '/board\n/x']) {
		rememberApp(bad, s);
		expect(takeAppReturn(s)).toBeNull();
	}
	// even a tampered stored value is refused
	s.setItem('app_return', JSON.stringify({ path: 'https://evil.example', at: Date.now() }));
	expect(takeAppReturn(s)).toBeNull();
	s.setItem('app_return', 'not json');
	expect(takeAppReturn(s)).toBeNull();
});

test('an old request is dropped', () => {
	const s = fakeStore();
	rememberApp('/board', s, 0);
	expect(takeAppReturn(s, 31 * 60 * 1000)).toBeNull();
});

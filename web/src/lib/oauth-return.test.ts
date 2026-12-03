import { expect, test } from 'vitest';
import { rememberConsent, takeConsentReturn } from './oauth-return.js';

const fakeStore = () => {
	const m = new Map<string, string>();
	return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const consent = '/oauth/consent?authorization_id=3f2a-9b';

test('the consent address comes back once, then is gone', () => {
	const s = fakeStore();
	rememberConsent(consent, s, 1000);
	expect(takeConsentReturn(s, 2000)).toBe(consent);
	expect(takeConsentReturn(s, 2000)).toBeNull();
});

test('an address that is not our consent page is never stored or returned', () => {
	const s = fakeStore();
	for (const bad of ['https://evil.example/oauth/consent?authorization_id=x', '//evil.example', '/settings', '/oauth/consent?authorization_id=x&next=//evil', '/oauth/consent']) {
		rememberConsent(bad, s);
		expect(takeConsentReturn(s)).toBeNull();
	}
	// even a tampered stored value is refused
	s.setItem('oauth_return', JSON.stringify({ path: 'https://evil.example', at: Date.now() }));
	expect(takeConsentReturn(s)).toBeNull();
	s.setItem('oauth_return', 'not json');
	expect(takeConsentReturn(s)).toBeNull();
});

test('an old request is dropped', () => {
	const s = fakeStore();
	rememberConsent(consent, s, 0);
	expect(takeConsentReturn(s, 11 * 60 * 1000)).toBeNull();
});

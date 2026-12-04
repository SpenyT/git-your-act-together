import { expect, test } from 'vitest';
import { cookieString } from './account-cookie.js';

test('on the real site the cookie spans every subdomain', () => {
	for (const host of ['gityouracttogether.com', 'www.gityouracttogether.com', 'docs.gityouracttogether.com']) {
		expect(cookieString('theme', 'light', 60, host)).toBe('theme=light; Domain=.gityouracttogether.com; Path=/; SameSite=Lax; Secure; Max-Age=60');
	}
});

test('anywhere else it stays on its own host, and a lookalike domain is not ours', () => {
	for (const host of ['localhost', 'dev.gityouracttogether.pages.dev', 'evilgityouracttogether.com']) {
		expect(cookieString('theme', 'dark', 60, host)).not.toContain('Domain=');
	}
});

test('the value is encoded', () => {
	expect(cookieString('gyat_account', 'a+b@x.com', 0, 'localhost')).toContain('gyat_account=a%2Bb%40x.com;');
});

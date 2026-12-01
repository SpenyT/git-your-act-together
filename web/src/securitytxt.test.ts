import { expect, test } from 'vitest';

// RFC 9116: a security.txt must carry an Expires date, and a stale one is worse than none.
// This fails 30 days before it lapses, so it gets renewed (bump `Expires`, at most a year out).
const files = import.meta.glob('/static/.well-known/security.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

test('security.txt exists, says whom to contact, and is not about to expire', () => {
	const text = Object.values(files)[0];
	expect(text, 'static/.well-known/security.txt is missing').toBeTruthy();
	expect(text).toMatch(/^Contact: mailto:\S+@\S+$/m);
	const expires = text.match(/^Expires: (\S+)$/m)?.[1];
	expect(expires, 'no Expires line').toBeTruthy();
	const days = (Date.parse(expires!) - Date.now()) / 86_400_000;
	expect(days, `security.txt expires in ${Math.round(days)} days: renew its Expires date`).toBeGreaterThan(30);
	expect(days, 'Expires must be less than a year away').toBeLessThan(366);
});

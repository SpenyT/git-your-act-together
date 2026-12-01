// Calendar secrets (a secret .ics address, a Google refresh token) are as good as a password to
// that calendar, so the database only ever holds them sealed: AES-256-GCM under a key only the
// Edge Functions have (CALENDAR_KEY). The user's id is bound in as additional data, so one
// user's sealed value won't open for another.
// Pure Web Crypto, so it runs (and is unit-tested) in Node as well as Deno.

const VERSION = 'v1.'; // ponytail: one key; a v2 prefix + second key is the rotation path

const enc = new TextEncoder();
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Imports a base64 32-byte key (e.g. `openssl rand -base64 32`). */
export async function importKey(base64: string): Promise<CryptoKey> {
	const raw = Uint8Array.from(atob(base64.trim()), (c) => c.charCodeAt(0));
	if (raw.length !== 32) throw new Error('CALENDAR_KEY must be 32 bytes, base64.');
	return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function seal(plain: string, userId: string, key: CryptoKey): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(userId) }, key, enc.encode(plain)));
	const out = new Uint8Array(iv.length + ct.length);
	out.set(iv);
	out.set(ct, iv.length);
	return VERSION + b64url(out);
}

/** The sealed text, or throws if it was tampered with, sealed for someone else, or under another key. */
export async function open(sealed: string, userId: string, key: CryptoKey): Promise<string> {
	if (!sealed.startsWith(VERSION)) throw new Error('Unknown sealed format.');
	const bytes = unb64url(sealed.slice(VERSION.length));
	const pt = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: enc.encode(userId) },
		key,
		bytes.slice(12)
	);
	return new TextDecoder().decode(pt);
}

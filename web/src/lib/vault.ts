// Optional end-to-end encryption of a user's own text (project names, item titles and notes, ...).
// One random data key per account encrypts every field (AES-256-GCM, native Web Crypto). That key
// is only ever stored *wrapped*, twice: by the passphrase (stretched with Argon2id in the WASM
// engine) and by a random recovery key. Either one unlocks it, and the server holds neither.
// Pure Web Crypto with the KDF passed in, so it is unit-tested in Node without WASM.

type Bytes = Uint8Array<ArrayBuffer>;
const enc = new TextEncoder();
const dec = new TextDecoder();

/** Encrypted values start with this, so plain and encrypted text can sit side by side. */
export const MARK = 'e1.';
/** What a field shows when it can't be decrypted (wrong key, tampered). */
export const UNREADABLE = '🔒';
export const MIN_PASSPHRASE = 12;

/** The text columns that are encrypted. Everything else (dates, minutes, colours) stays readable. */
export const FIELDS = {
	projects: ['code', 'name', 'note'],
	items: ['title', 'notes'],
	calendars: ['name'],
	commits: ['message'],
	labels: ['name', 'note']
} as const;
export type Table = keyof typeof FIELDS;

/** The name each value is sealed under: its table and column. */
const column = (table: Table, f: string) => `${table}.${f}`;

/** Argon2id cost: memory in KiB, passes, lanes (the OWASP minimum). Stored with the vault so it can be raised later. */
export type KdfParams = { m: number; t: number; p: number };
export const KDF_PARAMS: KdfParams = { m: 19456, t: 2, p: 1 };
export type Kdf = (passphrase: string, salt: Bytes, params: KdfParams) => Promise<Bytes>;

/** What the `vault` table stores: the data key wrapped by each way in, and how the passphrase is stretched. */
export interface VaultKeys {
	kdf: 'argon2id';
	kdf_params: KdfParams;
	kdf_salt: string;
	wrapped_by_passphrase: string;
	wrapped_by_recovery: string;
}

// --- encoding ---------------------------------------------------------------------------------

export function toB64u(bytes: Bytes): string {
	let s = '';
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); // chunked: long notes overflow a single spread
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const fromB64u = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function encrypt(key: CryptoKey, aad: string, plain: Bytes): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, plain));
	const out = new Uint8Array(iv.length + ct.length);
	out.set(iv);
	out.set(ct, iv.length);
	return toB64u(out);
}

async function decrypt(key: CryptoKey, aad: string, b64: string): Promise<Bytes> {
	const bytes = fromB64u(b64);
	return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: enc.encode(aad) }, key, bytes.slice(12)));
}

const aesKey = (raw: Bytes) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

// --- fields -----------------------------------------------------------------------------------

export const isSealed = (v: unknown): v is string => typeof v === 'string' && v.startsWith(MARK);

/** Encrypts one value. The user and column are bound in, so a value can't be moved to another column or account. */
export async function sealField(key: CryptoKey, userId: string, column: string, value: string): Promise<string> {
	return MARK + (await encrypt(key, `${userId}|${column}`, enc.encode(value)));
}

/**
 * Decrypts one value; anything not marked as encrypted passes through unchanged. Throws if it was tampered with.
 * Several keys are tried in order, so rows under either key read correctly in the middle of a rotation.
 */
export async function openField(key: CryptoKey | CryptoKey[], userId: string, column: string, value: string): Promise<string> {
	if (!isSealed(value)) return value;
	const keys = Array.isArray(key) ? key : [key];
	const aad = `${userId}|${column}`;
	const at = `${aad}|${value}`;
	for (const k of keys) {
		const hit = opened.get(k)?.get(at);
		if (hit !== undefined) return hit;
	}
	let last: unknown;
	for (const k of keys) {
		try {
			const plain = dec.decode(await decrypt(k, aad, value.slice(MARK.length)));
			let m = opened.get(k);
			if (!m) opened.set(k, (m = new Map()));
			if (m.size >= OPENED_MAX) m.clear(); // ponytail: drop all at the cap, an LRU if a session ever reads that much
			m.set(at, plain);
			return plain;
		} catch (e) {
			last = e;
		}
	}
	throw last;
}

/**
 * What each key has already opened, by account, column and sealed value: a refresh re-reads mostly the same values,
 * and a lookup is far cheaper than decrypting again. In memory only (the plain text is in the app's state anyway),
 * and only for the key that opened it: when that key goes (lock, sign-out, rotation), its entries go with it.
 */
const opened = new WeakMap<CryptoKey, Map<string, string>>();
const OPENED_MAX = 50_000;

/** A copy of the row (or partial patch) with its text columns encrypted. Other columns and nulls are untouched. */
export async function sealRow<T extends object>(key: CryptoKey, userId: string, table: Table, row: T): Promise<T> {
	const out = { ...(row as Record<string, unknown>) };
	for (const f of FIELDS[table]) {
		const v = out[f];
		if (typeof v === 'string' && !isSealed(v)) out[f] = await sealField(key, userId, column(table, f), v);
	}
	return out as T;
}

/** A copy of the row with its text columns decrypted. A value that can't be read becomes {@link UNREADABLE}. */
export async function openRow<T extends object>(key: CryptoKey | CryptoKey[], userId: string, table: Table, row: T): Promise<T> {
	const out = { ...(row as Record<string, unknown>) };
	for (const f of FIELDS[table]) {
		const v = out[f];
		if (isSealed(v)) out[f] = await openField(key, userId, column(table, f), v).catch(() => UNREADABLE);
	}
	return out as T;
}

// --- recovery key -----------------------------------------------------------------------------

// 32 symbols without 0, 1, I and O, so a handwritten or printed key can't be misread.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 160 random bits as `ABCD-EFGH-...` (8 groups of 4). */
export function newRecoveryKey(): { secret: Bytes; text: string } {
	const secret = crypto.getRandomValues(new Uint8Array(20));
	let bits = 0;
	let acc = 0;
	let chars = '';
	for (const b of secret) {
		acc = (acc << 8) | b;
		bits += 8;
		while (bits >= 5) chars += ALPHABET[(acc >> (bits -= 5)) & 31];
		acc &= (1 << bits) - 1;
	}
	return { secret, text: chars.match(/.{4}/g)!.join('-') };
}

/** The 20 secret bytes behind a typed recovery key; ignores case, dashes and spaces. Throws if it isn't one. */
export function parseRecoveryKey(text: string): Bytes {
	const chars = text.toUpperCase().replace(/[\s-]/g, '');
	if (chars.length !== 32 || [...chars].some((c) => !ALPHABET.includes(c))) throw new Error('That is not a recovery key.');
	const out = new Uint8Array(20);
	let bits = 0;
	let acc = 0;
	let n = 0;
	for (const c of chars) {
		acc = (acc << 5) | ALPHABET.indexOf(c);
		bits += 5;
		if (bits >= 8) out[n++] = (acc >> (bits -= 8)) & 255;
		acc &= (1 << bits) - 1;
	}
	return out;
}

// --- the vault --------------------------------------------------------------------------------

async function passphraseKey(passphrase: string, salt: Bytes, params: KdfParams, kdf: Kdf) {
	return aesKey(await kdf(passphrase.normalize('NFKC'), salt, params));
}

async function recoveryKey(secret: Bytes, userId: string) {
	const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
	return crypto.subtle.deriveKey(
		{ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(userId), info: enc.encode('vault recovery v1') },
		base,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);
}

const aadPass = (userId: string) => `${userId}|vault.passphrase`;
const aadRecovery = (userId: string) => `${userId}|vault.recovery`;
const aadPasskey = (userId: string) => `${userId}|vault.passkey`;
const aadPrevious = (userId: string) => `${userId}|vault.previous`;

/** The way back in the user gives: their passphrase, or their recovery key. */
export type Secret = { passphrase: string } | { recovery: string };

async function unwrapRaw(userId: string, keys: VaultKeys, secret: Secret, kdf: Kdf): Promise<Bytes> {
	if ('passphrase' in secret) {
		try {
			const kek = await passphraseKey(secret.passphrase, fromB64u(keys.kdf_salt), keys.kdf_params, kdf);
			return await decrypt(kek, aadPass(userId), keys.wrapped_by_passphrase);
		} catch {
			throw new Error('Wrong passphrase.');
		}
	}
	const kek = await recoveryKey(parseRecoveryKey(secret.recovery), userId); // throws "not a recovery key" for a malformed one
	try {
		return await decrypt(kek, aadRecovery(userId), keys.wrapped_by_recovery);
	} catch {
		throw new Error('Wrong recovery key.');
	}
}

async function wrap(userId: string, raw: Bytes, passphrase: string, recovery: Bytes, kdf: Kdf): Promise<VaultKeys> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const params = KDF_PARAMS;
	const byPass = await encrypt(await passphraseKey(passphrase, salt, params, kdf), aadPass(userId), raw);
	const byRecovery = await encrypt(await recoveryKey(recovery, userId), aadRecovery(userId), raw);
	return { kdf: 'argon2id', kdf_params: params, kdf_salt: toB64u(salt), wrapped_by_passphrase: byPass, wrapped_by_recovery: byRecovery };
}

async function make(userId: string, passphrase: string, kdf: Kdf) {
	const raw = crypto.getRandomValues(new Uint8Array(32));
	const recovery = newRecoveryKey();
	const keys = await wrap(userId, raw, passphrase, recovery.secret, kdf);
	return { raw, keys, dataKey: await aesKey(raw), recoveryKey: recovery.text };
}

/** A new vault: a fresh data key wrapped by `passphrase` and by a new recovery key (shown once). */
export async function createVault(userId: string, passphrase: string, kdf: Kdf) {
	const { raw, ...vault } = await make(userId, passphrase, kdf);
	raw.fill(0);
	return vault;
}

/**
 * A new data key, passphrase and recovery key, for a lost device: the old ones then open nothing new.
 * `wrappedPrevious` is the old data key under the new one, kept until every row is encrypted again.
 */
export async function rotateVault(userId: string, keys: VaultKeys, current: Secret, nextPassphrase: string, kdf: Kdf) {
	const old = await unwrapRaw(userId, keys, current, kdf);
	const { raw, ...vault } = await make(userId, nextPassphrase, kdf);
	const wrappedPrevious = await encrypt(vault.dataKey, aadPrevious(userId), old);
	old.fill(0);
	raw.fill(0);
	return { ...vault, wrappedPrevious };
}

/** The old data key of a rotation that was cut short, opened with the new one. */
export async function openPrevious(userId: string, newKey: CryptoKey, wrapped: string): Promise<CryptoKey> {
	const raw = await decrypt(newKey, aadPrevious(userId), wrapped);
	const key = await aesKey(raw);
	raw.fill(0);
	return key;
}

// --- passkey ----------------------------------------------------------------------------------

/** The WebAuthn PRF input for this account. Nothing is stored: each credential still gives a different output. */
export async function prfSalt(userId: string): Promise<Bytes> {
	return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`gyat vault prf v1|${userId}`)));
}

async function passkeyKey(prf: Bytes, userId: string) {
	const base = await crypto.subtle.importKey('raw', prf, 'HKDF', false, ['deriveKey']);
	return crypto.subtle.deriveKey(
		{ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(userId), info: enc.encode('vault passkey v1') },
		base,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);
}

/** The data key wrapped by a passkey's PRF output. `current` proves who is asking. */
export async function wrapForPasskey(userId: string, keys: VaultKeys, current: Secret, prf: Bytes, kdf: Kdf): Promise<string> {
	const raw = await unwrapRaw(userId, keys, current, kdf);
	const wrapped = await encrypt(await passkeyKey(prf, userId), aadPasskey(userId), raw);
	raw.fill(0);
	return wrapped;
}

/** The data key, from a passkey's PRF output. Throws "Wrong passkey." */
export async function unlockWithPasskey(userId: string, wrapped: string, prf: Bytes): Promise<CryptoKey> {
	try {
		const raw = await decrypt(await passkeyKey(prf, userId), aadPasskey(userId), wrapped);
		const key = await aesKey(raw);
		raw.fill(0);
		return key;
	} catch {
		throw new Error('Wrong passkey.');
	}
}

/** The data key, for use in this browser (not extractable). Throws "Wrong passphrase." or "Wrong recovery key." */
export async function unlock(userId: string, keys: VaultKeys, secret: Secret, kdf: Kdf): Promise<CryptoKey> {
	const raw = await unwrapRaw(userId, keys, secret, kdf);
	const key = await aesKey(raw);
	raw.fill(0);
	return key;
}

/**
 * The data key itself, as base64, for the one moment the user lets an assistant read their text
 * (see supabase/functions/mcp-grant). Needs the passphrase or recovery key again: the copy kept in
 * the browser can't be exported.
 */
export async function exportKey(userId: string, keys: VaultKeys, secret: Secret, kdf: Kdf): Promise<string> {
	const raw = await unwrapRaw(userId, keys, secret, kdf);
	const b64 = btoa(String.fromCharCode(...raw));
	raw.fill(0);
	return b64;
}

/** Re-wraps the same data key under a new passphrase (the recovery key is kept). `current` proves who is asking. */
export async function changePassphrase(userId: string, keys: VaultKeys, current: Secret, next: string, kdf: Kdf): Promise<VaultKeys> {
	const raw = await unwrapRaw(userId, keys, current, kdf);
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const wrapped = await encrypt(await passphraseKey(next, salt, KDF_PARAMS, kdf), aadPass(userId), raw);
	raw.fill(0);
	return { ...keys, kdf_params: KDF_PARAMS, kdf_salt: toB64u(salt), wrapped_by_passphrase: wrapped };
}

/** A new recovery key (the old one stops working). Returns the updated keys and the key to show once. */
export async function replaceRecovery(userId: string, keys: VaultKeys, current: Secret, kdf: Kdf) {
	const raw = await unwrapRaw(userId, keys, current, kdf);
	const recovery = newRecoveryKey();
	const wrapped = await encrypt(await recoveryKey(recovery.secret, userId), aadRecovery(userId), raw);
	raw.fill(0);
	return { keys: { ...keys, wrapped_by_recovery: wrapped }, recoveryKey: recovery.text };
}

// --- passphrase strength ----------------------------------------------------------------------

/** `count` random words joined with hyphens, e.g. `acid-acorn-...`, about 10.3 bits a word (5 words: 51 bits). */
export function generatePassphrase(words: readonly string[], count = 5): string {
	const limit = Math.floor(2 ** 32 / words.length) * words.length; // reject the uneven tail, so every word is equally likely
	const pick = () => {
		const r = new Uint32Array(1);
		do crypto.getRandomValues(r);
		while (r[0] >= limit);
		return words[r[0] % words.length];
	};
	return Array.from({ length: count }, pick).join('-');
}

/** 0 (too short) to 4 (strong): length first, with a nudge for mixing character types. `ponytail: swap in zxcvbn if weak passphrases show up.` */
export function strength(passphrase: string): 0 | 1 | 2 | 3 | 4 {
	if (passphrase.length < MIN_PASSPHRASE) return 0;
	const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((r) => r.test(passphrase)).length;
	const words = passphrase.trim().split(/[\s-]+/).length;
	if (words >= 5 && passphrase.length >= 19) return 4; // five or more words is strong however short the words are
	const score = (passphrase.length >= 16 ? 1 : 0) + (passphrase.length >= 24 ? 1 : 0) + (kinds >= 3 || words >= 4 ? 1 : 0);
	return (1 + score) as 1 | 2 | 3 | 4;
}

import { expect, test } from 'vitest';
import {
	changePassphrase,
	createVault,
	exportKey,
	generatePassphrase,
	MARK,
	newRecoveryKey,
	openField,
	openRow,
	parseRecoveryKey,
	replaceRecovery,
	sealField,
	sealRow,
	strength,
	UNREADABLE,
	unlock,
	type Kdf
} from './vault.js';

// A fast stand-in for Argon2id (the real one runs in the WASM engine and is tested in Rust).
const kdf: Kdf = async (pass, salt) => {
	const data = new Uint8Array([...new TextEncoder().encode(pass), ...salt]);
	return new Uint8Array(await crypto.subtle.digest('SHA-256', data));
};
const U = 'user-a';

test('a field opens only for its owner and column, and tampering is refused', async () => {
	const { dataKey } = await createVault(U, 'correct horse battery', kdf);
	const sealed = await sealField(dataKey, U, 'items.title', 'Midterm essay');
	expect(sealed.startsWith(MARK)).toBe(true);
	expect(sealed).not.toContain('Midterm');
	expect(await openField(dataKey, U, 'items.title', sealed)).toBe('Midterm essay');

	await expect(openField(dataKey, 'user-b', 'items.title', sealed)).rejects.toThrow(); // another account
	await expect(openField(dataKey, U, 'items.notes', sealed)).rejects.toThrow(); // another column
	const flipped = sealed.slice(0, -2) + (sealed.at(-2) === 'A' ? 'B' : 'A') + sealed.at(-1);
	await expect(openField(dataKey, U, 'items.title', flipped)).rejects.toThrow();
});

test('plain text passes through open, so plain and encrypted rows can mix', async () => {
	const { dataKey } = await createVault(U, 'correct horse battery', kdf);
	expect(await openField(dataKey, U, 'items.title', 'Just plain text')).toBe('Just plain text');
});

test('rows: only the text columns are sealed, nulls and other columns are left alone, and a bad value shows as locked', async () => {
	const { dataKey } = await createVault(U, 'correct horse battery', kdf);
	const row = { id: 'i1', title: 'Essay', notes: null, est_minutes: 90 };
	const sealed = await sealRow(dataKey, U, 'items', row);
	expect(sealed.id).toBe('i1');
	expect(sealed.est_minutes).toBe(90);
	expect(sealed.notes).toBeNull();
	expect(sealed.title).not.toBe('Essay');
	expect(await openRow(dataKey, U, 'items', sealed)).toEqual(row);
	expect(await sealRow(dataKey, U, 'items', { title: 'Only a patch' })).toHaveProperty('title'); // partial patches work

	const other = (await createVault(U, 'another long passphrase', kdf)).dataKey;
	expect((await openRow(other, U, 'items', sealed)).title).toBe(UNREADABLE);
});

test('the data key unlocks with the passphrase or the recovery key, and not with a wrong one', async () => {
	const { keys, dataKey, recoveryKey } = await createVault(U, 'correct horse battery', kdf);
	const sealed = await sealField(dataKey, U, 'courses.name', 'Biology');

	const byPass = await unlock(U, keys, { passphrase: 'correct horse battery' }, kdf);
	expect(await openField(byPass, U, 'courses.name', sealed)).toBe('Biology');
	const byRecovery = await unlock(U, keys, { recovery: recoveryKey.toLowerCase().replaceAll('-', ' ') }, kdf);
	expect(await openField(byRecovery, U, 'courses.name', sealed)).toBe('Biology');

	await expect(unlock(U, keys, { passphrase: 'wrong horse battery' }, kdf)).rejects.toThrow('Wrong passphrase.');
	await expect(unlock(U, keys, { recovery: newRecoveryKey().text }, kdf)).rejects.toThrow('Wrong recovery key.');
	await expect(unlock(U, keys, { recovery: 'nope' }, kdf)).rejects.toThrow('not a recovery key');
	await expect(unlock('user-b', keys, { passphrase: 'correct horse battery' }, kdf)).rejects.toThrow(); // another account's vault
});

test('changing the passphrase keeps the data readable; replacing the recovery key retires the old one', async () => {
	const { keys, dataKey, recoveryKey } = await createVault(U, 'correct horse battery', kdf);
	const sealed = await sealField(dataKey, U, 'courses.name', 'Biology');

	const next = await changePassphrase(U, keys, { recovery: recoveryKey }, 'a brand new passphrase', kdf);
	await expect(unlock(U, next, { passphrase: 'correct horse battery' }, kdf)).rejects.toThrow();
	expect(await openField(await unlock(U, next, { passphrase: 'a brand new passphrase' }, kdf), U, 'courses.name', sealed)).toBe('Biology');
	expect(await openField(await unlock(U, next, { recovery: recoveryKey }, kdf), U, 'courses.name', sealed)).toBe('Biology'); // recovery still works

	const replaced = await replaceRecovery(U, next, { passphrase: 'a brand new passphrase' }, kdf);
	await expect(unlock(U, replaced.keys, { recovery: recoveryKey }, kdf)).rejects.toThrow();
	expect(await openField(await unlock(U, replaced.keys, { recovery: replaced.recoveryKey }, kdf), U, 'courses.name', sealed)).toBe('Biology');
});

test('recovery keys round-trip through their text form', () => {
	for (let i = 0; i < 20; i++) {
		const k = newRecoveryKey();
		expect(k.text).toMatch(/^([A-HJ-NP-Z2-9]{4}-){7}[A-HJ-NP-Z2-9]{4}$/);
		expect(parseRecoveryKey(k.text)).toEqual(k.secret);
	}
});

test('a long title and a long note of 4-byte characters stay under the database limits for encrypted text', async () => {
	const { dataKey } = await createVault(U, 'correct horse battery', kdf);
	const title = await sealField(dataKey, U, 'items.title', '😀'.repeat(300));
	const notes = await sealField(dataKey, U, 'items.notes', '😀'.repeat(10000));
	expect(title.length).toBeLessThanOrEqual(2000);
	expect(notes.length).toBeLessThanOrEqual(60000);
	expect(await openField(dataKey, U, 'items.notes', notes)).toBe('😀'.repeat(10000));
});

test('a generated passphrase is five listed words, differs each time, and rates strong', async () => {
	const { WORDS } = await import('./wordlist.js');
	expect(WORDS).toHaveLength(1295);
	expect(new Set(WORDS).size).toBe(1295); // no repeats
	expect(WORDS.every((w) => /^[a-z]{3,5}$/.test(w))).toBe(true); // nothing the hyphens could confuse
	const seen = new Set<string>();
	for (let i = 0; i < 50; i++) {
		const p = generatePassphrase(WORDS);
		const parts = p.split('-');
		expect(parts).toHaveLength(5);
		expect(parts.every((w) => WORDS.includes(w))).toBe(true);
		expect(strength(p)).toBe(4);
		seen.add(p);
	}
	expect(seen.size).toBe(50);
	// every word can come up, not just the first ones
	const hits = new Set<string>();
	for (let i = 0; i < 4000; i++) hits.add(generatePassphrase(WORDS, 1));
	expect(hits.size).toBeGreaterThan(1100);
});

test('passphrase strength: short is 0, longer and more varied is stronger', () => {
	expect(strength('short')).toBe(0);
	expect(strength('abcdefghijkl')).toBe(1);
	expect(strength('abcdefghijklmnopqr')).toBe(2);
	expect(strength('correct horse battery staple')).toBe(4);
});

test('the exported key opens what the browser sealed, and the browser opens what the server seals', async () => {
	const { keys, dataKey, recoveryKey } = await createVault(U, 'correct horse battery', kdf);
	const sealed = await sealField(dataKey, U, 'items.title', 'Midterm essay');
	for (const secret of [{ passphrase: 'correct horse battery' }, { recovery: recoveryKey }]) {
		const b64 = await exportKey(U, keys, secret, kdf);
		const server = await crypto.subtle.importKey('raw', Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt', 'decrypt']);
		expect(await openField(server, U, 'items.title', sealed)).toBe('Midterm essay');
		expect(await openField(dataKey, U, 'items.title', await sealField(server, U, 'items.title', 'From the server'))).toBe('From the server');
	}
	await expect(exportKey(U, keys, { passphrase: 'wrong one' }, kdf)).rejects.toThrow('Wrong passphrase.');
});

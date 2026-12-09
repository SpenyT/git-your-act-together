import { expect, test, vi } from 'vitest';
import {
	changePassphrase,
	createVault,
	exportKey,
	generatePassphrase,
	MARK,
	newRecoveryKey,
	openField,
	openPrevious,
	openRow,
	parseRecoveryKey,
	replaceRecovery,
	rotateVault,
	sealField,
	sealRow,
	strength,
	UNREADABLE,
	unlock,
	unlockWithPasskey,
	wrapForPasskey,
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

test('a value read again comes from memory, only for the key, account and column that opened it', async () => {
	const { dataKey } = await createVault(U, 'correct horse battery', kdf);
	const other = (await createVault(U, 'another long passphrase', kdf)).dataKey;
	const sealed = await sealField(dataKey, U, 'items.title', 'Midterm essay');
	const decrypt = vi.spyOn(crypto.subtle, 'decrypt');
	try {
		expect(await openField(dataKey, U, 'items.title', sealed)).toBe('Midterm essay');
		expect(await openField(dataKey, U, 'items.title', sealed)).toBe('Midterm essay');
		expect(decrypt).toHaveBeenCalledTimes(1); // a refresh re-reads mostly the same values
		await expect(openField(other, U, 'items.title', sealed)).rejects.toThrow(); // another key gets nothing from memory
		await expect(openField(dataKey, 'user-b', 'items.title', sealed)).rejects.toThrow(); // another account
		await expect(openField(dataKey, U, 'items.notes', sealed)).rejects.toThrow(); // another column
	} finally {
		decrypt.mockRestore();
	}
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

test('project text is sealed under its own name', async () => {
	const { dataKey } = await createVault(U, 'correct horse battery', kdf);
	const sealed = await sealRow(dataKey, U, 'projects', { code: 'PHIL 101', name: 'Ethics', note: 'Tuesdays' });
	expect(await openField(dataKey, U, 'projects.name', sealed.name)).toBe('Ethics');
	expect(await openField(dataKey, U, 'projects.note', sealed.note)).toBe('Tuesdays');
	expect(await openRow(dataKey, U, 'projects', sealed)).toEqual({ code: 'PHIL 101', name: 'Ethics', note: 'Tuesdays' });
});

test('the data key unlocks with the passphrase or the recovery key, and not with a wrong one', async () => {
	const { keys, dataKey, recoveryKey } = await createVault(U, 'correct horse battery', kdf);
	const sealed = await sealField(dataKey, U, 'projects.name', 'Biology');

	const byPass = await unlock(U, keys, { passphrase: 'correct horse battery' }, kdf);
	expect(await openField(byPass, U, 'projects.name', sealed)).toBe('Biology');
	const byRecovery = await unlock(U, keys, { recovery: recoveryKey.toLowerCase().replaceAll('-', ' ') }, kdf);
	expect(await openField(byRecovery, U, 'projects.name', sealed)).toBe('Biology');

	await expect(unlock(U, keys, { passphrase: 'wrong horse battery' }, kdf)).rejects.toThrow('Wrong passphrase.');
	await expect(unlock(U, keys, { recovery: newRecoveryKey().text }, kdf)).rejects.toThrow('Wrong recovery key.');
	await expect(unlock(U, keys, { recovery: 'nope' }, kdf)).rejects.toThrow('not a recovery key');
	await expect(unlock('user-b', keys, { passphrase: 'correct horse battery' }, kdf)).rejects.toThrow(); // another account's vault
});

test('changing the passphrase keeps the data readable; replacing the recovery key retires the old one', async () => {
	const { keys, dataKey, recoveryKey } = await createVault(U, 'correct horse battery', kdf);
	const sealed = await sealField(dataKey, U, 'projects.name', 'Biology');

	const next = await changePassphrase(U, keys, { recovery: recoveryKey }, 'a brand new passphrase', kdf);
	await expect(unlock(U, next, { passphrase: 'correct horse battery' }, kdf)).rejects.toThrow();
	expect(await openField(await unlock(U, next, { passphrase: 'a brand new passphrase' }, kdf), U, 'projects.name', sealed)).toBe('Biology');
	expect(await openField(await unlock(U, next, { recovery: recoveryKey }, kdf), U, 'projects.name', sealed)).toBe('Biology'); // recovery still works

	const replaced = await replaceRecovery(U, next, { passphrase: 'a brand new passphrase' }, kdf);
	await expect(unlock(U, replaced.keys, { recovery: recoveryKey }, kdf)).rejects.toThrow();
	expect(await openField(await unlock(U, replaced.keys, { recovery: replaced.recoveryKey }, kdf), U, 'projects.name', sealed)).toBe('Biology');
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

test('a passkey unlocks the data key, and the wrong PRF output or account is refused', async () => {
	const { keys, dataKey } = await createVault(U, 'correct horse battery', kdf);
	const prf = crypto.getRandomValues(new Uint8Array(32));
	const wrapped = await wrapForPasskey(U, keys, { passphrase: 'correct horse battery' }, prf, kdf);
	const sealed = await sealField(dataKey, U, 'items.title', 'Essay');
	const key = await unlockWithPasskey(U, wrapped, prf);
	expect(await openField(key, U, 'items.title', sealed)).toBe('Essay');

	await expect(unlockWithPasskey(U, wrapped, crypto.getRandomValues(new Uint8Array(32)))).rejects.toThrow('Wrong passkey.');
	await expect(unlockWithPasskey('user-b', wrapped, prf)).rejects.toThrow('Wrong passkey.');
	await expect(wrapForPasskey(U, keys, { passphrase: 'not the passphrase' }, prf, kdf)).rejects.toThrow('Wrong passphrase.');
});

test('after a rotation the new secrets open the new key, the old ones fail, and old rows still read with [new, previous]', async () => {
	const first = await createVault(U, 'correct horse battery', kdf);
	const old = await sealField(first.dataKey, U, 'items.title', 'Midterm essay');
	const next = await rotateVault(U, first.keys, { passphrase: 'correct horse battery' }, 'a brand new passphrase', kdf);

	const fresh = await unlock(U, next.keys, { passphrase: 'a brand new passphrase' }, kdf);
	await expect(openField(fresh, U, 'items.title', old)).rejects.toThrow(); // the new key alone can't read old rows
	const previous = await openPrevious(U, fresh, next.wrappedPrevious);
	expect(await openField([fresh, previous], U, 'items.title', old)).toBe('Midterm essay');
	const again = await sealField(fresh, U, 'items.title', 'Midterm essay');
	expect(await openField([fresh, previous], U, 'items.title', again)).toBe('Midterm essay');
	expect(await openRow([fresh, previous], U, 'items', await sealRow(previous, U, 'items', { title: 'Old row' }))).toEqual({ title: 'Old row' });

	await expect(unlock(U, next.keys, { passphrase: 'correct horse battery' }, kdf)).rejects.toThrow('Wrong passphrase.');
	await expect(unlock(U, next.keys, { recovery: first.recoveryKey }, kdf)).rejects.toThrow('Wrong recovery key.');
	expect((await unlock(U, next.keys, { recovery: next.recoveryKey }, kdf)).algorithm).toBeTruthy();
	await expect(openPrevious(U, first.dataKey, next.wrappedPrevious)).rejects.toThrow(); // only the new key opens it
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

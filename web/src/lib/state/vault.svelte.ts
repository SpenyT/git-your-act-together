import { m } from '../paraglide/messages.js';
import { supabase, type Row } from '../supabase.js';
import { deriveKey, initEngine } from '../engine/index.js';
import {
	changePassphrase as rewrapPassphrase,
	createVault,
	exportKey,
	replaceRecovery as rewrapRecovery,
	unlock as unlockKey,
	type Kdf,
	type KdfParams,
	type Secret,
	type VaultKeys
} from '../vault.js';

/** Argon2id runs in the WASM engine. It blocks the page for about a second, so let a "working…" state paint first. */
const kdf: Kdf = async (passphrase, salt, { m, t, p }) => {
	await new Promise((r) => setTimeout(r, 30));
	await initEngine();
	return new Uint8Array(deriveKey(passphrase, salt, m, t, p));
};

// The unlocked key is kept in this browser only, as a key that can't be exported, so a reload
// doesn't ask for the passphrase again. It is tied to the vault it opens (by that vault's
// recovery wrapper), so a vault made anew elsewhere makes this copy stale.
const cache = {
	run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
		return new Promise((resolve) => {
			try {
				const open = indexedDB.open('gyat-vault', 1);
				open.onupgradeneeded = () => open.result.createObjectStore('keys');
				open.onerror = () => resolve(undefined);
				open.onsuccess = () => {
					const db = open.result;
					const done = (v?: T) => {
						db.close();
						resolve(v);
					};
					const req = fn(db.transaction('keys', mode).objectStore('keys'));
					req.onsuccess = () => done(req.result);
					req.onerror = () => done();
				};
			} catch {
				resolve(undefined); // private windows may have no IndexedDB: the passphrase is asked each visit
			}
		});
	},
	get: (userId: string) => cache.run<{ key: CryptoKey; fp: string }>('readonly', (s) => s.get(userId)),
	put: (userId: string, key: CryptoKey, fp: string) => cache.run('readwrite', (s) => s.put({ key, fp }, userId)),
	drop: (userId: string) => cache.run('readwrite', (s) => s.delete(userId))
};

const toKeys = (r: Row<'vault'>): VaultKeys => ({
	kdf: 'argon2id',
	kdf_params: r.kdf_params as KdfParams,
	kdf_salt: r.kdf_salt!,
	wrapped_by_passphrase: r.wrapped_by_passphrase!,
	wrapped_by_recovery: r.wrapped_by_recovery!
});

/** A message fit to show for an error from the vault. */
export function vaultMessage(e: unknown): string {
	const text = e instanceof Error ? e.message : '';
	if (text === 'Wrong passphrase.') return m.vault_wrong_pass();
	if (text === 'Wrong recovery key.') return m.vault_wrong_recovery();
	if (text === 'That is not a recovery key.') return m.vault_bad_recovery();
	return m.vault_failed();
}

const check = (r: { error: { message: string } | null }) => {
	if (r.error) throw new Error(r.error.message);
};

/**
 * Optional end-to-end encryption (see vault.ts). `status`:
 * - `ask`: the user hasn't been asked yet. `off`: asked, and chose not to (or turned it off).
 * - `locked`: encryption is on but this browser has no key yet. `on`: unlocked, so text is encrypted on the way out.
 */
class Vault {
	status = $state<'loading' | 'ask' | 'off' | 'locked' | 'on'>('loading');
	/** The data key, once unlocked. Null while plain text is in use or the vault is locked. */
	key: CryptoKey | null = null;
	private keys: VaultKeys | null = null;
	private userId = '';

	/** True while the app must show the ask or unlock screen instead of the user's data. */
	get gated() {
		return this.status === 'ask' || this.status === 'locked';
	}

	async init(userId: string) {
		this.userId = userId;
		const { data, error } = await supabase.from('vault').select('*').maybeSingle();
		if (error) throw new Error(error.message);
		this.key = null;
		this.keys = null;
		if (!data) {
			this.status = 'ask';
		} else if (!data.wrapped_by_passphrase) {
			this.status = 'off';
		} else {
			this.keys = toKeys(data);
			const cached = await cache.get(userId);
			if (cached?.fp === this.keys.wrapped_by_recovery) {
				this.key = cached.key;
				this.status = 'on';
			} else this.status = 'locked';
		}
	}

	/** Another device turned encryption on (the data came back as ciphertext): ask again from the top. */
	recheck() {
		return this.userId ? this.init(this.userId) : Promise.resolve();
	}

	/** "Skip for now": remember that we asked, so it isn't asked again. */
	async skip() {
		check(await supabase.from('vault').upsert({ user_id: this.userId }));
		this.status = 'off';
	}

	/** Turn encryption on. Returns the recovery key, which is shown once and never stored. */
	async setup(passphrase: string) {
		const v = await createVault(this.userId, passphrase, kdf);
		check(await supabase.from('vault').upsert({ user_id: this.userId, ...v.keys }));
		await cache.put(this.userId, v.dataKey, v.keys.wrapped_by_recovery);
		this.keys = v.keys;
		this.key = v.dataKey;
		this.status = 'on';
		return v.recoveryKey;
	}

	/** Throws "Wrong passphrase." or "Wrong recovery key." */
	async unlock(secret: Secret) {
		if (!this.keys) throw new Error('Encryption is not set up.');
		const key = await unlockKey(this.userId, this.keys, secret, kdf);
		await cache.put(this.userId, key, this.keys.wrapped_by_recovery);
		this.key = key;
		this.status = 'on';
	}

	/** Proves who is asking before something risky: throws "Wrong passphrase." or "Wrong recovery key.". */
	async verify(secret: Secret) {
		if (!this.keys) throw new Error('Encryption is not set up.');
		await unlockKey(this.userId, this.keys, secret, kdf);
	}

	/** The data key as base64, for an assistant the user is connecting. Throws "Wrong passphrase." or "Wrong recovery key.". */
	async shareKey(secret: Secret) {
		if (!this.keys) throw new Error('Encryption is not set up.');
		return exportKey(this.userId, this.keys, secret, kdf);
	}

	/** A new passphrase. `current` (the old passphrase or the recovery key) proves who is asking. */
	async changePassphrase(current: Secret, next: string) {
		if (!this.keys) throw new Error('Encryption is not set up.');
		const keys = await rewrapPassphrase(this.userId, this.keys, current, next, kdf);
		check(await supabase.from('vault').update({ ...keys }).eq('user_id', this.userId));
		this.keys = keys;
	}

	/** A new recovery key (the old one stops working). Returns it, to be shown once. */
	async replaceRecovery(current: Secret) {
		if (!this.keys) throw new Error('Encryption is not set up.');
		const r = await rewrapRecovery(this.userId, this.keys, current, kdf);
		check(await supabase.from('vault').update({ ...r.keys }).eq('user_id', this.userId));
		this.keys = r.keys;
		if (this.key) await cache.put(this.userId, this.key, r.keys.wrapped_by_recovery);
		return r.recoveryKey;
	}

	/** Forget the key in this browser; the passphrase is asked for again. */
	async lock() {
		await cache.drop(this.userId);
		this.key = null;
		this.status = 'locked';
	}

	/** Back to plain text. Call after every row has been decrypted (data.convert('open')). */
	async turnOff() {
		check(
			await supabase
				.from('vault')
				.update({ kdf: null, kdf_params: null, kdf_salt: null, wrapped_by_passphrase: null, wrapped_by_recovery: null })
				.eq('user_id', this.userId)
		);
		await cache.drop(this.userId);
		this.key = null;
		this.keys = null;
		this.status = 'off';
	}

	/**
	 * For a user who lost both the passphrase and the recovery key: delete what can no longer
	 * be read (courses with their items, calendars, the change log) and the vault, and start over.
	 * The account stays.
	 */
	async reset() {
		for (const table of ['courses', 'calendars', 'commits'] as const) check(await supabase.from(table).delete().eq('user_id', this.userId));
		check(await supabase.from('vault').delete().eq('user_id', this.userId));
		await cache.drop(this.userId);
		this.key = null;
		this.keys = null;
		this.status = 'ask';
	}

	/** On sign-out: this browser forgets the key. */
	async forget() {
		if (this.userId) await cache.drop(this.userId);
		this.key = null;
		this.keys = null;
		this.status = 'loading';
	}
}

export const vault = new Vault();

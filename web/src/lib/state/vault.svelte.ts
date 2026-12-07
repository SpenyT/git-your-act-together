import { m } from '../paraglide/messages.js';
import { supabase, type Row } from '../supabase.js';
import { deriveKey, initEngine } from '../engine/index.js';
import { createPasskey, getPrf } from '../passkey.js';
import {
	changePassphrase as rewrapPassphrase,
	createVault,
	openPrevious,
	exportKey,
	replaceRecovery as rewrapRecovery,
	rotateVault,
	unlock as unlockKey,
	unlockWithPasskey as openWithPasskey,
	wrapForPasskey,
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
	drop: (userId: string) => cache.run('readwrite', (s) => s.delete(userId)),
	clear: () => cache.run('readwrite', (s) => s.clear())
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
	if (text === 'Wrong passkey.') return m.vault_wrong_passkey();
	if (text === "This passkey can't unlock encryption") return m.vault_passkey_unsupported();
	return m.vault_failed();
}

const check = (r: { error: { message: string } | null }) => {
	if (r.error) throw new Error(r.error.message);
};

/** "Chrome on Windows", enough to tell this browser from the others in the device list. */
function deviceLabel(): string {
	const ua = navigator.userAgent;
	const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
	const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
	return (os ? `${browser} · ${os}` : browser).slice(0, 100);
}

/**
 * Optional end-to-end encryption (see vault.ts). `status`:
 * - `ask`: the user hasn't been asked yet. `off`: asked, and chose not to (or turned it off).
 * - `locked`: encryption is on but this browser has no key yet. `on`: unlocked, so text is encrypted on the way out.
 */
class Vault {
	status = $state<'loading' | 'ask' | 'off' | 'locked' | 'on'>('loading');
	/** The data key, once unlocked. Null while plain text is in use or the vault is locked. */
	key: CryptoKey | null = null;
	/** The old data key while a rotation is unfinished (some rows are still under it). */
	previous: CryptoKey | null = null;
	private wrapped: VaultKeys | null = null;
	private wrappedPrevious: string | null = null;
	private userId = '';
	private listening = false;
	/** The passkeys that can unlock this vault. */
	passkeys = $state<Row<'vault_passkeys'>[]>([]);
	/** Every browser signed in to this account, loaded by Settings. */
	devices = $state<Row<'devices'>[]>([]);
	/** This browser's row in `devices`. */
	deviceId = $state('');
	/** True when this browser was signed out from another one: the layout sends it to sign-in. */
	revoked = false;

	/** What rows are opened with: the data key, and the old one too in the middle of a rotation. */
	get keys(): CryptoKey[] | null {
		return this.key ? (this.previous ? [this.key, this.previous] : [this.key]) : null;
	}

	/** True while the app must show the ask or unlock screen instead of the user's data. */
	get gated() {
		return this.status === 'ask' || this.status === 'locked';
	}

	async init(userId: string) {
		this.userId = userId;
		if (!this.listening) {
			this.listening = true;
			// the session ended (revoked or signed out everywhere): this browser forgets its key too
			supabase.auth.onAuthStateChange((event) => {
				if (event === 'SIGNED_OUT') void this.forget();
			});
		}
		await this.register(userId);
		if (this.revoked) return;
		const { data, error } = await supabase.from('vault').select('*').maybeSingle();
		if (error) throw new Error(error.message);
		this.key = null;
		this.previous = null;
		this.wrapped = null;
		this.wrappedPrevious = data?.wrapped_previous ?? null;
		this.passkeys = [];
		if (!data) {
			this.status = 'ask';
		} else if (!data.wrapped_by_passphrase) {
			this.status = 'off';
		} else {
			this.wrapped = toKeys(data);
			await this.loadPasskeys();
			const cached = await cache.get(userId);
			if (cached?.fp === this.wrapped.wrapped_by_recovery) await this.adopt(cached.key, false);
			else this.status = 'locked';
		}
	}

	/** Lists this browser among the devices, or finds out it was revoked. Runs for every user, encrypted or not. */
	private async register(userId: string) {
		const slot = `gyat-device:${userId}`;
		const { data: auth } = await supabase.auth.getClaims();
		const sessionId = (auth?.claims.session_id as string | undefined) ?? null;
		const id = localStorage.getItem(slot);
		const row = id ? (await supabase.from('devices').select('*').eq('id', id).maybeSingle()).data : null;
		// a revoked row only counts for the session it ended: signing in again on this browser starts a new one
		if (row?.revoked_at && row.session_id === sessionId) {
			await cache.drop(userId);
			await supabase.auth.signOut({ scope: 'local' });
			this.revoked = true;
			return;
		}
		this.revoked = false;
		if (row && !row.revoked_at) {
			check(await supabase.from('devices').update({ last_seen_at: new Date().toISOString(), session_id: sessionId }).eq('id', row.id));
			this.deviceId = row.id;
			return;
		}
		const made = await supabase.from('devices').insert({ label: deviceLabel(), session_id: sessionId }).select('id').single();
		check(made);
		this.deviceId = made.data!.id;
		localStorage.setItem(slot, this.deviceId);
	}

	/** This browser now holds the key. Picks up the old key too if a rotation was cut short. */
	private async adopt(key: CryptoKey, remember = true) {
		if (remember) await cache.put(this.userId, key, this.wrapped!.wrapped_by_recovery);
		this.key = key;
		this.previous = this.wrappedPrevious ? await openPrevious(this.userId, key, this.wrappedPrevious) : null;
		this.status = 'on';
	}

	private async loadPasskeys() {
		const { data, error } = await supabase.from('vault_passkeys').select('*').order('created_at');
		if (error) throw new Error(error.message);
		this.passkeys = data;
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
		this.wrapped = v.keys;
		this.key = v.dataKey;
		this.status = 'on';
		return v.recoveryKey;
	}

	/** Throws "Wrong passphrase." or "Wrong recovery key." */
	async unlock(secret: Secret) {
		if (!this.wrapped) throw new Error('Encryption is not set up.');
		await this.adopt(await unlockKey(this.userId, this.wrapped, secret, kdf));
	}

	/** Asks for a passkey and unlocks with it. Throws "Wrong passkey." if it isn't one of this account's. */
	async unlockWithPasskey() {
		const { credentialId, prf } = await getPrf(this.userId);
		const row = this.passkeys.find((p) => p.credential_id === credentialId);
		if (!row) throw new Error('Wrong passkey.');
		await this.adopt(await openWithPasskey(this.userId, row.wrapped_key, prf));
	}

	/** Makes a passkey and wraps the data key for it. `current` (passphrase or recovery key) proves who is asking. */
	async addPasskey(current: Secret, label = deviceLabel()) {
		await this.verify(current); // before the passkey is made, so a wrong passphrase leaves nothing behind
		const { data: auth } = await supabase.auth.getClaims();
		const { credentialId, prf } = await createPasskey(this.userId, (auth?.claims.email as string | undefined) ?? this.userId);
		const wrappedKey = await wrapForPasskey(this.userId, this.wrapped!, current, prf, kdf);
		check(await supabase.from('vault_passkeys').insert({ credential_id: credentialId, label: label.trim().slice(0, 100) || 'Passkey', wrapped_key: wrappedKey }));
		await this.loadPasskeys();
	}

	async removePasskey(credentialId: string) {
		check(await supabase.from('vault_passkeys').delete().eq('credential_id', credentialId));
		this.passkeys = this.passkeys.filter((p) => p.credential_id !== credentialId);
	}

	async loadDevices() {
		const { data, error } = await supabase.from('devices').select('*').is('revoked_at', null).order('last_seen_at', { ascending: false });
		if (error) throw new Error(error.message);
		this.devices = data;
	}

	/** Ends that browser's session and makes it forget its key. */
	async revokeDevice(id: string) {
		check(await supabase.rpc('revoke_device', { device: id }));
		this.devices = this.devices.filter((d) => d.id !== id);
	}

	/** Flags every device as revoked, for a global sign-out (which ends the sessions themselves). */
	async revokeAll() {
		check(await supabase.from('devices').update({ revoked_at: new Date().toISOString() }).eq('user_id', this.userId).is('revoked_at', null));
	}

	/**
	 * Rotation, steps 1 to 5 (the caller then re-encrypts every row and calls `endRotation`): a new data key,
	 * passphrase and recovery key, with the old data key kept (wrapped by the new one) until the rows are done.
	 * Passkeys wrapped the old key, so they go. Every other device is signed out. Returns the new recovery key.
	 */
	async beginRotation(current: Secret, next: string) {
		if (!this.wrapped) throw new Error('Encryption is not set up.');
		const r = await rotateVault(this.userId, this.wrapped, current, next, kdf); // also verifies `current`
		check(await supabase.from('vault_passkeys').delete().eq('user_id', this.userId));
		check(await supabase.from('vault').update({ ...r.keys, wrapped_previous: r.wrappedPrevious }).eq('user_id', this.userId));
		this.passkeys = [];
		this.wrapped = r.keys;
		this.wrappedPrevious = r.wrappedPrevious;
		await this.adopt(r.dataKey);
		const others = await supabase.from('devices').select('id').eq('user_id', this.userId).is('revoked_at', null).neq('id', this.deviceId);
		check(others);
		for (const d of others.data!) check(await supabase.rpc('revoke_device', { device: d.id }));
		await supabase.auth.signOut({ scope: 'others' });
		return r.recoveryKey;
	}

	/** Every row is under the new key: the old one is no longer needed. */
	async endRotation() {
		check(await supabase.from('vault').update({ wrapped_previous: null }).eq('user_id', this.userId));
		this.wrappedPrevious = null;
		this.previous = null;
	}

	/** Proves who is asking before something risky: throws "Wrong passphrase." or "Wrong recovery key.". */
	async verify(secret: Secret) {
		if (!this.wrapped) throw new Error('Encryption is not set up.');
		await unlockKey(this.userId, this.wrapped, secret, kdf);
	}

	/** The data key as base64, for an assistant the user is connecting. Throws "Wrong passphrase." or "Wrong recovery key.". */
	async shareKey(secret: Secret) {
		if (!this.wrapped) throw new Error('Encryption is not set up.');
		return exportKey(this.userId, this.wrapped, secret, kdf);
	}

	/** A new passphrase. `current` (the old passphrase or the recovery key) proves who is asking. */
	async changePassphrase(current: Secret, next: string) {
		if (!this.wrapped) throw new Error('Encryption is not set up.');
		const keys = await rewrapPassphrase(this.userId, this.wrapped, current, next, kdf);
		check(await supabase.from('vault').update({ ...keys }).eq('user_id', this.userId));
		this.wrapped = keys;
	}

	/** A new recovery key (the old one stops working). Returns it, to be shown once. */
	async replaceRecovery(current: Secret) {
		if (!this.wrapped) throw new Error('Encryption is not set up.');
		const r = await rewrapRecovery(this.userId, this.wrapped, current, kdf);
		check(await supabase.from('vault').update({ ...r.keys }).eq('user_id', this.userId));
		this.wrapped = r.keys;
		if (this.key) await cache.put(this.userId, this.key, r.keys.wrapped_by_recovery);
		return r.recoveryKey;
	}

	/** Forget the key in this browser; the passphrase is asked for again. */
	async lock() {
		await cache.drop(this.userId);
		this.key = null;
		this.previous = null;
		this.status = 'locked';
	}

	/** Back to plain text. Call after every row has been decrypted (data.convert('open')). */
	async turnOff() {
		check(await supabase.from('vault_passkeys').delete().eq('user_id', this.userId));
		check(
			await supabase
				.from('vault')
				.update({ kdf: null, kdf_params: null, kdf_salt: null, wrapped_by_passphrase: null, wrapped_by_recovery: null, wrapped_previous: null })
				.eq('user_id', this.userId)
		);
		await cache.drop(this.userId);
		this.key = null;
		this.previous = null;
		this.wrapped = null;
		this.wrappedPrevious = null;
		this.passkeys = [];
		this.status = 'off';
	}

	/**
	 * For a user who lost both the passphrase and the recovery key: delete what can no longer
	 * be read (projects with their items, calendars, the change log) and the vault, and start over.
	 * The account stays.
	 */
	async reset() {
		for (const table of ['projects', 'calendars', 'commits'] as const) check(await supabase.from(table).delete().eq('user_id', this.userId));
		check(await supabase.from('vault_passkeys').delete().eq('user_id', this.userId));
		check(await supabase.from('vault').delete().eq('user_id', this.userId)); // takes wrapped_previous with it
		await cache.drop(this.userId);
		this.key = null;
		this.previous = null;
		this.wrapped = null;
		this.wrappedPrevious = null;
		this.passkeys = [];
		this.status = 'ask';
	}

	/** Signed out without us noticing (revoked, or signed out everywhere): no key may stay behind in this browser. */
	forgetAll() {
		return cache.clear();
	}

	/** On sign-out: this browser forgets the key. */
	async forget() {
		if (this.userId) await cache.drop(this.userId);
		this.key = null;
		this.previous = null;
		this.wrapped = null;
		this.status = 'loading';
	}
}

export const vault = new Vault();

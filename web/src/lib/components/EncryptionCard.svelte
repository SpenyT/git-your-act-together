<script lang="ts">
	// Settings → Encryption: turn it on or off, change the passphrase, get a new recovery key, lock this browser.
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { notify } from '#lib/state/ui.svelte.js';
	import { vault, vaultMessage } from '#lib/state/vault.svelte.js';
	import { passkeysSupported } from '#lib/passkey.js';
	import type { Secret } from '#lib/vault.js';
	import PassphraseFields from './PassphraseFields.svelte';
	import RecoveryKey from './RecoveryKey.svelte';
	import SettingRow from './SettingRow.svelte';
	import VaultSetup from './VaultSetup.svelte';

	let setting = $state(false);
	let panel = $state<null | 'change' | 'recovery' | 'off' | 'passkey' | 'lost'>(null);
	let useRecovery = $state(false);
	let current = $state('');
	let next = $state('');
	let nextOk = $state(false);
	let newKey = $state('');
	let saved = $state(false);
	let rotating = $state(false);
	let busy = $state(false);
	let err = $state('');

	async function run(fn: () => Promise<void>) {
		busy = true;
		err = '';
		try {
			await fn();
		} catch (x) {
			err = vaultMessage(x);
		} finally {
			busy = false;
		}
	}

	const close = () => ((panel = null), (useRecovery = false), (saved = rotating = false), (current = next = newKey = err = ''));
	const secret = (): Secret => (useRecovery ? { recovery: current } : { passphrase: current });
	const flip = () => ((useRecovery = !useRecovery), (current = ''), (err = ''));

	function change(e: SubmitEvent) {
		e.preventDefault();
		return run(async () => {
			await vault.changePassphrase({ passphrase: current }, next);
			close();
			notify(m.set_vault_changed());
		});
	}

	function replaceKey(e: SubmitEvent) {
		e.preventDefault();
		return run(async () => {
			newKey = await vault.replaceRecovery({ passphrase: current });
			current = '';
		});
	}

	/** Turning it off needs the passphrase or the recovery key, like changing either does. */
	function turnOff(e: SubmitEvent) {
		e.preventDefault();
		return run(async () => {
			await vault.verify(useRecovery ? { recovery: current } : { passphrase: current });
			const left = await data.convert('open'); // decrypt every row first, so nothing is left unreadable
			if (left) err = m.set_vault_unreadable({ count: left });
			else {
				await vault.turnOff();
				close();
			}
		});
	}

	function addPasskey(e: SubmitEvent) {
		e.preventDefault();
		return run(async () => {
			await vault.addPasskey(secret());
			close();
			notify(m.set_vault_passkey_added());
		});
	}

	/** Steps 1 to 5 of a rotation: the new keys exist and are shown; the rows are re-encrypted once the key is saved. */
	function lost(e: SubmitEvent) {
		e.preventDefault();
		return run(async () => {
			newKey = await vault.beginRotation(secret(), next);
			current = next = '';
		});
	}

	function finishLost() {
		rotating = true;
		return run(async () => {
			await data.finishRotation();
			close();
			notify(m.set_vault_rotated());
		}).finally(() => (rotating = false));
	}

	async function lock() {
		await vault.lock();
		location.reload(); // a clean start: the unlock screen, with nothing decrypted left in memory
	}

	/** Everything the account holds, as plain JSON, to keep before a big change (the same file as Settings → Your data). */
	async function backup() {
		err = '';
		try {
			const { downloadMine } = await import('../export.js');
			await downloadMine();
		} catch {
			err = m.set_export_failed();
		}
	}
</script>

{#if setting}
	<VaultSetup oncomplete={() => (setting = false)} oncancel={() => (setting = false)} />
{:else if vault.status === 'on'}
	{#if !panel}<p class="status"><span class="dot" aria-hidden="true"></span>{m.set_vault_status_on()}</p>{/if}
	<p class="help">{m.set_vault_on_help()}</p>
	{#if panel === 'change'}
		<form class="stack" onsubmit={change}>
			<label class="field">
				<span class="label">{m.set_vault_current()}</span>
				<input class="input" type="password" bind:value={current} autocomplete="current-password" required />
			</label>
			<PassphraseFields bind:value={next} bind:ok={nextOk} label={m.set_vault_new()} />
			{#if err}<p class="err" role="alert">{err}</p>{/if}
			<div class="actions">
				<button class="btn btn-primary" disabled={!nextOk || !current || busy}>{busy ? m.vault_working() : m.vault_save()}</button>
				<button type="button" class="btn btn-ghost" onclick={close}>{m.vault_back()}</button>
			</div>
		</form>
	{:else if panel === 'recovery'}
		{#if newKey}
			<div class="stack">
				<p class="help">{m.set_vault_key_replaced()}</p>
				<RecoveryKey value={newKey} />
				<div class="actions"><button class="btn" onclick={close}>{m.vault_continue()}</button></div>
			</div>
		{:else}
			<form class="stack" onsubmit={replaceKey}>
				<label class="field">
					<span class="label">{m.set_vault_current()}</span>
					<input class="input" type="password" bind:value={current} autocomplete="current-password" required />
				</label>
				{#if err}<p class="err" role="alert">{err}</p>{/if}
				<div class="actions">
					<button class="btn btn-primary" disabled={!current || busy}>{busy ? m.vault_working() : m.set_vault_new_key()}</button>
					<button type="button" class="btn btn-ghost" onclick={close}>{m.vault_back()}</button>
				</div>
			</form>
		{/if}
	{:else if panel === 'passkey'}
		<form class="stack" onsubmit={addPasskey}>
			<p class="help">{m.set_vault_passkey_hint()}</p>
			<label class="field">
				<span class="label">{useRecovery ? m.vault_recovery() : m.vault_pass()}</span>
				<input class="input" type="password" bind:value={current} autocomplete={useRecovery ? 'off' : 'current-password'} autocapitalize="none" spellcheck="false" required />
			</label>
			{#if err}<p class="err" role="alert">{err}</p>{/if}
			<div class="actions">
				<button class="btn btn-primary" disabled={!current || busy}>{busy ? m.vault_working() : m.set_vault_passkey_add()}</button>
				<button type="button" class="btn btn-ghost" disabled={busy} onclick={flip}>{useRecovery ? m.vault_use_pass() : m.vault_use_recovery()}</button>
				<button type="button" class="btn btn-ghost" disabled={busy} onclick={close}>{m.vault_back()}</button>
			</div>
		</form>
	{:else if panel === 'lost'}
		{#if newKey}
			<div class="stack">
				<p class="help">{m.set_vault_lost_key()}</p>
				<RecoveryKey value={newKey} />
				<label class="saved"><input type="checkbox" bind:checked={saved} />{m.vault_key_saved()}</label>
				{#if err}<p class="err" role="alert">{err}</p>{/if}
				<div class="actions"><button class="btn btn-primary" disabled={!saved || busy} onclick={finishLost}>{rotating ? m.set_vault_rotating() : m.vault_continue()}</button></div>
			</div>
		{:else}
			<form class="stack" onsubmit={lost}>
				<p class="help">{m.set_vault_lost_help()}</p>
				<label class="field">
					<span class="label">{useRecovery ? m.vault_recovery() : m.set_vault_current()}</span>
					<input class="input" type="password" bind:value={current} autocomplete={useRecovery ? 'off' : 'current-password'} autocapitalize="none" spellcheck="false" required />
				</label>
				<PassphraseFields bind:value={next} bind:ok={nextOk} label={m.set_vault_new()} />
				{#if err}<p class="err" role="alert">{err}</p>{/if}
				<div class="actions">
					<button class="btn btn-danger" disabled={!nextOk || !current || busy}>{busy ? m.vault_working() : m.set_vault_lost_do()}</button>
					<button type="button" class="btn btn-ghost" disabled={busy} onclick={flip}>{useRecovery ? m.vault_use_pass() : m.vault_use_recovery()}</button>
					<button type="button" class="btn btn-ghost" disabled={busy} onclick={close}>{m.vault_back()}</button>
				</div>
			</form>
		{/if}
	{:else if panel === 'off'}
		<form class="stack" onsubmit={turnOff}>
			<p class="help">{m.set_vault_turn_off_help()}</p>
			<label class="field">
				<span class="label">{useRecovery ? m.vault_recovery() : m.vault_pass()}</span>
				<input class="input" type="password" bind:value={current} autocomplete={useRecovery ? 'off' : 'current-password'} autocapitalize="none" spellcheck="false" required />
			</label>
			{#if err}<p class="err" role="alert">{err}</p>{/if}
			<div class="actions">
				<button class="btn btn-danger" disabled={!current || busy}>{busy ? m.set_vault_decrypting() : m.set_vault_turn_off()}</button>
				<button type="button" class="btn btn-ghost" disabled={busy} onclick={() => ((useRecovery = !useRecovery), (current = ''), (err = ''))}>
					{useRecovery ? m.vault_use_pass() : m.vault_use_recovery()}
				</button>
				<button type="button" class="btn btn-ghost" disabled={busy} onclick={close}>{m.vault_back()}</button>
			</div>
		</form>
	{:else}
		<SettingRow title={m.set_vault_row_pass()} hint={m.set_vault_row_pass_d()}>
			<button class="btn" onclick={() => (panel = 'change')}>{m.set_vault_v_change()}</button>
		</SettingRow>
		<SettingRow title={m.set_vault_row_recovery()} hint={m.set_vault_row_recovery_d()}>
			<button class="btn" onclick={() => (panel = 'recovery')}>{m.set_vault_v_replace()}</button>
		</SettingRow>
		{#if passkeysSupported()}
			<SettingRow title={m.set_vault_passkeys()} hint={m.set_vault_passkeys_help()}>
				<button class="btn" onclick={() => (panel = 'passkey')}>{m.set_vault_passkey_add()}</button>
			</SettingRow>
			{#if vault.passkeys.length}
				<ul class="plist">
					{#each vault.passkeys as p (p.credential_id)}
						<li>
							<span>{p.label}</span>
							<button class="btn btn-ghost" onclick={() => run(() => vault.removePasskey(p.credential_id))}>{m.set_vault_passkey_remove()}</button>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
		<SettingRow title={m.set_vault_row_browser()} hint={m.set_vault_row_browser_d()}>
			<button class="btn" onclick={lock}>{m.set_vault_v_lock()}</button>
		</SettingRow>
		<SettingRow title={m.set_vault_row_backup()} hint={m.set_vault_row_backup_d()}>
			<button class="btn" onclick={backup}>{m.set_vault_v_backup()}</button>
		</SettingRow>
		{#if err}<p class="err" role="alert">{err}</p>{/if}
		<h3 class="sub">{m.set_vault_danger()}</h3>
		<div class="danger">
			<SettingRow title={m.set_vault_lost()} hint={m.set_vault_row_lost_d()}>
				<button class="btn btn-danger" onclick={() => (panel = 'lost')}>{m.set_vault_v_lost()}</button>
			</SettingRow>
			<SettingRow title={m.set_vault_row_off()} hint={m.set_vault_row_off_d()}>
				<button class="btn btn-danger" onclick={() => (panel = 'off')}>{m.set_vault_turn_off()}</button>
			</SettingRow>
		</div>
	{/if}
{:else}
	<p class="help">{m.set_vault_off_help()}</p>
	<div class="actions">
		<button class="btn btn-primary" onclick={() => (setting = true)}>{m.set_vault_turn_on()}</button>
		<button class="btn" onclick={backup}>{m.set_vault_backup()}</button>
	</div>
{/if}

<style>
	.help {
		margin: -6px 0 14px;
		color: var(--muted);
		max-width: 62ch;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.stack .help {
		margin: 0;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.status {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		margin: 0 0 8px;
		padding: 3px 10px 3px 9px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--ok) 13%, transparent);
		color: var(--ok);
		font-size: 12.5px;
		font-weight: 600;
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: currentColor;
	}
	/* the risky actions sit apart, in a card of their own */
	.sub {
		margin: 22px 0 8px;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--muted);
	}
	.danger {
		padding: 0 14px;
		border: 1px solid color-mix(in srgb, var(--danger) 30%, var(--line));
		border-radius: 10px;
	}
	.danger :global(.row:first-child) {
		border-top: 0;
	}
	.plist {
		list-style: none;
		margin: -4px 0 4px;
		padding: 0 0 0 14px;
		border-left: 2px solid var(--line);
	}
	.plist li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		min-height: 42px;
	}
	.plist li + li {
		border-top: 1px solid var(--line);
	}
	.saved {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.err {
		margin: 10px 0 0;
		color: var(--danger);
		font-size: 13.5px;
	}
	.btn-danger {
		color: var(--danger);
		border-color: color-mix(in srgb, var(--danger) 40%, var(--line));
	}
	.btn-danger:hover:not(:disabled) {
		background: var(--danger-wash);
	}
</style>

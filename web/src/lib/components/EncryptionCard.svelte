<script lang="ts">
	// Settings → Encryption: turn it on or off, change the passphrase, get a new recovery key, lock this browser.
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { notify } from '#lib/state/ui.svelte.js';
	import { vault, vaultMessage } from '#lib/state/vault.svelte.js';
	import PassphraseFields from './PassphraseFields.svelte';
	import VaultSetup from './VaultSetup.svelte';

	let setting = $state(false);
	let panel = $state<null | 'change' | 'recovery'>(null);
	let current = $state('');
	let next = $state('');
	let nextOk = $state(false);
	let newKey = $state('');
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

	const close = () => ((panel = null), (current = next = newKey = err = ''));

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

	async function turnOff() {
		if (!confirm(m.set_vault_turn_off_confirm())) return;
		await run(async () => {
			const left = await data.convert('open'); // decrypt every row first, so nothing is left unreadable
			if (left) err = m.set_vault_unreadable({ count: left });
			else await vault.turnOff();
		});
	}

	async function lock() {
		await vault.lock();
		location.reload(); // a clean start: the unlock screen, with nothing decrypted left in memory
	}

	/** Everything the student wrote, as plain JSON, to keep before a big change. */
	function backup() {
		const { courses, items, branches, calendars, commits, logs, availability, overrides } = data;
		const json = JSON.stringify({ exported_at: new Date().toISOString(), courses, items, branches, calendars, commits, logs, availability, overrides }, null, 2);
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
		a.download = 'study-backup.json';
		a.click();
		URL.revokeObjectURL(a.href);
	}
</script>

{#if setting}
	<VaultSetup oncomplete={() => (setting = false)} oncancel={() => (setting = false)} />
{:else if vault.status === 'on'}
	<p class="help">{m.set_vault_on_help()}</p>
	{#if panel === 'change'}
		<form onsubmit={change}>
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
			<p class="help">{m.set_vault_key_replaced()}</p>
			<p class="key" data-testid="recovery-key">{newKey}</p>
			<div class="actions"><button class="btn" onclick={close}>{m.vault_continue()}</button></div>
		{:else}
			<form onsubmit={replaceKey}>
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
	{:else}
		<div class="actions">
			<button class="btn" onclick={() => (panel = 'change')}>{m.set_vault_change()}</button>
			<button class="btn" onclick={() => (panel = 'recovery')}>{m.set_vault_new_key()}</button>
			<button class="btn" onclick={lock}>{m.set_vault_lock()}</button>
			<button class="btn" onclick={backup}>{m.set_vault_backup()}</button>
			<button class="btn btn-danger" disabled={busy} onclick={turnOff}>{busy ? m.set_vault_decrypting() : m.set_vault_turn_off()}</button>
		</div>
		{#if err}<p class="err" role="alert">{err}</p>{/if}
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
		gap: 5px;
		margin-bottom: 10px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.key {
		margin: 0 0 12px;
		padding: 14px;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
		font-size: 16px;
		letter-spacing: 0.08em;
		word-break: break-all;
		user-select: all;
		background: var(--bg);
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

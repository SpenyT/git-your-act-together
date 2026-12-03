<script lang="ts">
	// Turning encryption on: choose a passphrase (typed or generated), then save the recovery key
	// (shown once), then the user's existing text is encrypted in place. Used by the first-sign-in
	// screen and Settings.
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { passkeysSupported } from '#lib/passkey.js';
	import { vault, vaultMessage } from '#lib/state/vault.svelte.js';
	import Notice from './Notice.svelte';
	import PassphraseFields from './PassphraseFields.svelte';
	import RecoveryKey from './RecoveryKey.svelte';

	/** `headingId`/`level`: the gate points its dialog at this heading; Settings sits under its own h2. */
	let { oncomplete, oncancel, headingId, level = 'h3' }: { oncomplete: () => void; oncancel?: () => void; headingId?: string; level?: 'h2' | 'h3' } = $props();

	let step = $state<'pass' | 'key'>('pass');
	let pass = $state('');
	let ok = $state(false);
	let busy = $state(false);
	let err = $state('');
	let recoveryKey = $state('');
	let saved = $state(false);
	let passkeyAdded = $state(false);

	async function addPasskey() {
		busy = true;
		err = '';
		try {
			await vault.addPasskey({ passphrase: pass });
			passkeyAdded = true;
		} catch (x) {
			err = vaultMessage(x);
		} finally {
			busy = false;
		}
	}

	async function create(e: SubmitEvent) {
		e.preventDefault();
		if (!ok || busy) return;
		busy = true;
		err = '';
		try {
			recoveryKey = await vault.setup(pass); // the passphrase stays in memory until this step is done, for a passkey
			step = 'key';
		} catch (x) {
			err = vaultMessage(x);
		} finally {
			busy = false;
		}
	}

	async function finish() {
		busy = true;
		err = '';
		try {
			await data.convert('seal'); // encrypt what is already saved; new text is encrypted as it is written
			pass = '';
			oncomplete();
		} catch {
			err = m.vault_failed();
		} finally {
			busy = false;
		}
	}
</script>

{#if step === 'pass'}
	<form class="stack" onsubmit={create}>
		<svelte:element this={level} id={headingId} class="title">{m.vault_pass_title()}</svelte:element>
		<PassphraseFields bind:value={pass} bind:ok />
		{#if err}<p class="err" role="alert">{err}</p>{/if}
		<div class="actions">
			<button class="btn btn-primary" disabled={!ok || busy}>{busy ? m.vault_working() : m.vault_create()}</button>
			{#if oncancel}<button type="button" class="btn btn-ghost" disabled={busy} onclick={oncancel}>{m.vault_back()}</button>{/if}
		</div>
	</form>
{:else}
	<div class="stack">
		<div class="lead">
			<svelte:element this={level} id={headingId} class="title">{m.vault_key_title()}</svelte:element>
			<p class="help">{m.vault_key_help()}</p>
		</div>
		<RecoveryKey value={recoveryKey} />
		<Notice>{m.vault_key_warn()}</Notice>
		{#if passkeysSupported() && !passkeyAdded}
			<div class="actions"><button type="button" class="btn" disabled={busy} onclick={addPasskey}>{m.vault_passkey_add_too()}</button></div>
		{:else if passkeyAdded}
			<p class="help" role="status">{m.set_vault_passkey_added()}</p>
		{/if}
		<label class="saved"><input type="checkbox" bind:checked={saved} />{m.vault_key_saved()}</label>
		{#if err}<p class="err" role="alert">{err}</p>{/if}
		<div class="actions">
			<button class="btn btn-primary" disabled={!saved || busy} onclick={finish}>{busy ? m.vault_encrypting() : m.vault_continue()}</button>
		</div>
	</div>
{/if}

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.lead {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.title {
		margin: 0;
		font-size: 17px;
		font-weight: 600;
		letter-spacing: -0.015em;
	}
	.help {
		margin: 0;
		color: var(--muted);
		max-width: 62ch;
	}
	.saved {
		display: flex;
		align-items: center;
		gap: 10px;
		cursor: pointer;
	}
	.saved input {
		width: 16px;
		height: 16px;
		accent-color: var(--accent);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.err {
		margin: 0;
		color: var(--danger);
		font-size: 13.5px;
	}
</style>

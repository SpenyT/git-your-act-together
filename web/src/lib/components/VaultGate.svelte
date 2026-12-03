<script lang="ts">
	// Shown instead of the app until the user has answered the encryption question (first
	// sign-in) or unlocked their data (encryption is on and this browser doesn't have the key).
	import { goto } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { passkeysSupported } from '#lib/passkey.js';
	import { vault, vaultMessage } from '#lib/state/vault.svelte.js';
	import Notice from './Notice.svelte';
	import PassphraseFields from './PassphraseFields.svelte';
	import VaultSetup from './VaultSetup.svelte';

	let { onready }: { onready: () => void } = $props();

	let mode = $state<'ask' | 'setup' | 'unlock' | 'newpass' | 'reset'>(vault.status === 'locked' ? 'unlock' : 'ask');
	let useRecovery = $state(false);
	let secret = $state('');
	let newPass = $state('');
	let newOk = $state(false);
	let confirmText = $state('');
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

	const skip = () =>
		run(async () => {
			await vault.skip();
			onready();
		});

	function unlock(e: SubmitEvent) {
		e.preventDefault();
		return run(async () => {
			await vault.unlock(useRecovery ? { recovery: secret } : { passphrase: secret });
			if (useRecovery) mode = 'newpass'; // they got in with the recovery key: offer a new passphrase
			else onready();
		});
	}

	const unlockPasskey = () =>
		run(async () => {
			await vault.unlockWithPasskey();
			onready();
		});

	function savePass(e: SubmitEvent) {
		e.preventDefault();
		return run(async () => {
			await vault.changePassphrase({ recovery: secret }, newPass);
			onready();
		});
	}

	const reset = () =>
		run(async () => {
			await vault.reset();
			secret = confirmText = '';
			mode = 'ask';
		});

	async function signOut() {
		await data.signOut();
		goto('/login');
	}
</script>

<div class="gate" role="dialog" aria-modal="true" aria-labelledby="gate-h">
	<div class="card">
		{#if mode === 'ask'}
			<div class="stack">
				<div class="lead">
					<h2 id="gate-h">{m.vault_ask_title()}</h2>
					<p>{m.vault_ask_body()}</p>
				</div>
				<Notice>{m.vault_ask_warn()}</Notice>
				{#if err}<p class="err" role="alert">{err}</p>{/if}
				<div class="actions">
					<button class="btn btn-primary" disabled={busy} onclick={() => (mode = 'setup')}>{m.vault_ask_yes()}</button>
					<button class="btn" disabled={busy} onclick={skip}>{m.vault_ask_skip()}</button>
				</div>
				<p class="small">{m.vault_ask_later()}</p>
			</div>
		{:else if mode === 'setup'}
			<VaultSetup oncomplete={onready} oncancel={() => (mode = 'ask')} headingId="gate-h" level="h2" />
		{:else if mode === 'unlock'}
			<form class="stack" onsubmit={unlock}>
				<div class="lead">
					<h2 id="gate-h">{m.vault_unlock_title()}</h2>
					<p>{m.vault_unlock_help()}</p>
				</div>
				{#if vault.passkeys.length && passkeysSupported()}
					<button type="button" class="btn btn-primary" disabled={busy} onclick={unlockPasskey}>{m.vault_passkey_unlock()}</button>
					<p class="small">{m.vault_or_pass()}</p>
				{/if}
				<div class="field">
					<label class="label" for="gate-secret">{useRecovery ? m.vault_recovery() : m.vault_pass()}</label>
					<input id="gate-secret" class="input" type="password" bind:value={secret} autocomplete={useRecovery ? 'off' : 'current-password'} autocapitalize="none" spellcheck="false" required />
				</div>
				{#if err}<p class="err" role="alert">{err}</p>{/if}
				<div class="actions">
					<button class="btn" class:btn-primary={!vault.passkeys.length} disabled={busy || !secret}>{busy ? m.vault_unlocking() : m.vault_unlock()}</button>
					<button type="button" class="btn btn-ghost" disabled={busy} onclick={() => ((useRecovery = !useRecovery), (secret = ''), (err = ''))}>
						{useRecovery ? m.vault_use_pass() : m.vault_use_recovery()}
					</button>
				</div>
				<p class="small">
					<button type="button" class="link" onclick={() => ((mode = 'reset'), (err = ''))}>{m.vault_forgot()}</button>
					<span aria-hidden="true">·</span>
					<button type="button" class="link" onclick={signOut}>{m.vault_signout()}</button>
				</p>
			</form>
		{:else if mode === 'newpass'}
			<form class="stack" onsubmit={savePass}>
				<div class="lead">
					<h2 id="gate-h">{m.vault_newpass_title()}</h2>
					<p>{m.vault_newpass_help()}</p>
				</div>
				<PassphraseFields bind:value={newPass} bind:ok={newOk} />
				{#if err}<p class="err" role="alert">{err}</p>{/if}
				<div class="actions">
					<button class="btn btn-primary" disabled={!newOk || busy}>{busy ? m.vault_working() : m.vault_save()}</button>
					<button type="button" class="btn btn-ghost" disabled={busy} onclick={onready}>{m.vault_skip_newpass()}</button>
				</div>
			</form>
		{:else}
			<div class="stack">
				<div class="lead">
					<h2 id="gate-h">{m.vault_reset_title()}</h2>
					<p>{m.vault_reset_help()}</p>
				</div>
				<div class="field">
					<label class="label" for="gate-reset">{m.vault_reset_type()}</label>
					<input id="gate-reset" class="input" bind:value={confirmText} autocomplete="off" autocapitalize="characters" spellcheck="false" />
				</div>
				{#if err}<p class="err" role="alert">{err}</p>{/if}
				<div class="actions">
					<button class="btn btn-danger" disabled={busy || confirmText !== 'RESET'} onclick={reset}>{busy ? m.vault_working() : m.vault_reset_do()}</button>
					<button class="btn btn-ghost" disabled={busy} onclick={() => ((mode = 'unlock'), (err = ''))}>{m.vault_back()}</button>
				</div>
			</div>
		{/if}
	</div>
</div>

<style>
	.gate {
		position: fixed;
		inset: 0;
		z-index: 100;
		display: grid;
		place-items: center;
		padding: 16px;
		overflow: auto;
		background: var(--bg);
	}
	.card {
		width: 100%;
		max-width: 440px;
		padding: 24px;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.lead {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h2 {
		margin: 0;
		font-size: 20px;
		font-weight: 600;
		letter-spacing: -0.02em;
	}
	.lead p {
		margin: 0;
		color: var(--muted);
		max-width: 62ch;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.small {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0;
		font-size: 12.5px;
		color: var(--faint);
	}
	.err {
		margin: 0;
		color: var(--danger);
		font-size: 13.5px;
	}
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--muted);
		font: inherit;
		cursor: pointer;
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	.link:hover {
		color: var(--text);
	}
	.link:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 2px;
		border-radius: 2px;
	}
	.btn-danger {
		color: var(--danger);
		border-color: color-mix(in srgb, var(--danger) 40%, var(--line));
	}
	.btn-danger:hover:not(:disabled) {
		background: var(--danger-wash);
	}
	@media (max-width: 480px) {
		.card {
			padding: 20px;
		}
		.actions .btn {
			flex: 1 1 auto;
		}
	}
</style>

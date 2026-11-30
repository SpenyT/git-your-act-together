<script lang="ts">
	// Shown instead of the app until the student has answered the encryption question (first
	// sign-in) or unlocked their data (encryption is on and this browser doesn't have the key).
	import { goto } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { vault, vaultMessage } from '#lib/state/vault.svelte.js';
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
			<h2 id="gate-h">{m.vault_ask_title()}</h2>
			<p>{m.vault_ask_body()}</p>
			<p class="warn">{m.vault_ask_warn()}</p>
			<div class="actions">
				<button class="btn btn-primary" disabled={busy} onclick={() => (mode = 'setup')}>{m.vault_ask_yes()}</button>
				<button class="btn" disabled={busy} onclick={skip}>{m.vault_ask_skip()}</button>
			</div>
			<p class="small">{m.vault_ask_later()}</p>
		{:else if mode === 'setup'}
			<h2 id="gate-h">{m.vault_ask_title()}</h2>
			<VaultSetup oncomplete={onready} oncancel={() => (mode = 'ask')} />
		{:else if mode === 'unlock'}
			<h2 id="gate-h">{m.vault_unlock_title()}</h2>
			<p>{m.vault_unlock_help()}</p>
			<form onsubmit={unlock}>
				<label class="field">
					<span class="label">{useRecovery ? m.vault_recovery() : m.vault_pass()}</span>
					<input class="input" type="password" bind:value={secret} autocomplete={useRecovery ? 'off' : 'current-password'} required />
				</label>
				{#if err}<p class="err" role="alert">{err}</p>{/if}
				<div class="actions">
					<button class="btn btn-primary" disabled={busy || !secret}>{busy ? m.vault_unlocking() : m.vault_unlock()}</button>
					<button type="button" class="btn btn-ghost" disabled={busy} onclick={() => ((useRecovery = !useRecovery), (secret = ''), (err = ''))}>
						{useRecovery ? m.vault_use_pass() : m.vault_use_recovery()}
					</button>
				</div>
			</form>
			<p class="small">
				<button class="link" onclick={() => ((mode = 'reset'), (err = ''))}>{m.vault_forgot()}</button>
				·
				<button class="link" onclick={signOut}>{m.vault_signout()}</button>
			</p>
		{:else if mode === 'newpass'}
			<h2 id="gate-h">{m.vault_newpass_title()}</h2>
			<p>{m.vault_newpass_help()}</p>
			<form onsubmit={savePass}>
				<PassphraseFields bind:value={newPass} bind:ok={newOk} />
				{#if err}<p class="err" role="alert">{err}</p>{/if}
				<div class="actions">
					<button class="btn btn-primary" disabled={!newOk || busy}>{busy ? m.vault_working() : m.vault_save()}</button>
					<button type="button" class="btn btn-ghost" disabled={busy} onclick={onready}>{m.vault_skip_newpass()}</button>
				</div>
			</form>
		{:else}
			<h2 id="gate-h">{m.vault_reset_title()}</h2>
			<p>{m.vault_reset_help()}</p>
			<label class="field">
				<span class="label">{m.vault_reset_type()}</span>
				<input class="input" bind:value={confirmText} autocomplete="off" />
			</label>
			{#if err}<p class="err" role="alert">{err}</p>{/if}
			<div class="actions">
				<button class="btn btn-danger" disabled={busy || confirmText !== 'RESET'} onclick={reset}>{busy ? m.vault_working() : m.vault_reset_do()}</button>
				<button class="btn btn-ghost" disabled={busy} onclick={() => ((mode = 'unlock'), (err = ''))}>{m.vault_back()}</button>
			</div>
		{/if}
		{#if err && (mode === 'ask' || mode === 'setup')}<p class="err" role="alert">{err}</p>{/if}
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
	}
	h2 {
		margin: 0 0 12px;
		font-size: 20px;
		font-weight: 600;
		letter-spacing: -0.02em;
	}
	p {
		margin: 0 0 12px;
		color: var(--muted);
		max-width: 62ch;
	}
	.warn {
		color: var(--text);
	}
	.small {
		margin: 16px 0 0;
		font-size: 12.5px;
		color: var(--faint);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 5px;
		margin-bottom: 12px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.err {
		margin: 0 0 10px;
		color: var(--danger);
		font-size: 13.5px;
	}
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent-text);
		font: inherit;
		cursor: pointer;
		text-decoration: underline;
	}
	.btn-danger {
		color: var(--danger);
		border-color: color-mix(in srgb, var(--danger) 40%, var(--line));
	}
</style>

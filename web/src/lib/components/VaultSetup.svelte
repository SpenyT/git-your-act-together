<script lang="ts">
	// Turning encryption on: choose a passphrase, then save the recovery key (shown once), then
	// the student's existing text is encrypted in place. Used by the first-sign-in screen and Settings.
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { vault, vaultMessage } from '#lib/state/vault.svelte.js';
	import PassphraseFields from './PassphraseFields.svelte';

	let { oncomplete, oncancel }: { oncomplete: () => void; oncancel?: () => void } = $props();

	let step = $state<'pass' | 'key'>('pass');
	let pass = $state('');
	let ok = $state(false);
	let busy = $state(false);
	let err = $state('');
	let recoveryKey = $state('');
	let saved = $state(false);
	let copied = $state(false);

	async function create(e: SubmitEvent) {
		e.preventDefault();
		if (!ok || busy) return;
		busy = true;
		err = '';
		try {
			recoveryKey = await vault.setup(pass);
			pass = '';
			step = 'key';
		} catch (x) {
			err = vaultMessage(x);
		} finally {
			busy = false;
		}
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(recoveryKey);
			copied = true;
		} catch {
			/* not allowed here: the key is on screen to copy by hand */
		}
	}

	function download() {
		const text = `${m.common_app_name()}\n${m.vault_key_title()}\n\n${recoveryKey}\n\n${m.vault_key_warn()}\n`;
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
		a.download = 'recovery-key.txt';
		a.click();
		URL.revokeObjectURL(a.href);
	}

	async function finish() {
		busy = true;
		err = '';
		try {
			await data.convert('seal'); // encrypt what is already saved; new text is encrypted as it is written
			oncomplete();
		} catch {
			err = m.vault_failed();
		} finally {
			busy = false;
		}
	}
</script>

{#if step === 'pass'}
	<form onsubmit={create}>
		<h3>{m.vault_pass_title()}</h3>
		<PassphraseFields bind:value={pass} bind:ok />
		{#if err}<p class="err" role="alert">{err}</p>{/if}
		<div class="actions">
			<button class="btn btn-primary" disabled={!ok || busy}>{busy ? m.vault_working() : m.vault_create()}</button>
			{#if oncancel}<button type="button" class="btn btn-ghost" disabled={busy} onclick={oncancel}>{m.vault_back()}</button>{/if}
		</div>
	</form>
{:else}
	<h3>{m.vault_key_title()}</h3>
	<p class="help">{m.vault_key_help()}</p>
	<p class="key" data-testid="recovery-key">{recoveryKey}</p>
	<div class="actions">
		<button class="btn" onclick={copy}>{copied ? m.vault_key_copied() : m.vault_key_copy()}</button>
		<button class="btn" onclick={download}>{m.vault_key_download()}</button>
	</div>
	<p class="warn">{m.vault_key_warn()}</p>
	<label class="saved"><input type="checkbox" bind:checked={saved} />{m.vault_key_saved()}</label>
	{#if err}<p class="err" role="alert">{err}</p>{/if}
	<div class="actions">
		<button class="btn btn-primary" disabled={!saved || busy} onclick={finish}>{busy ? m.vault_encrypting() : m.vault_continue()}</button>
	</div>
{/if}

<style>
	h3 {
		margin: 0 0 12px;
		font-size: 15px;
		font-weight: 600;
	}
	.help {
		margin: 0 0 12px;
		color: var(--muted);
		max-width: 62ch;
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
	.warn {
		margin: 14px 0 10px;
		color: var(--danger);
		font-size: 13.5px;
	}
	.saved {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 14px;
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
</style>

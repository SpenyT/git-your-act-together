<script lang="ts">
	// A recovery key on screen, with Copy and Download. It is shown once and never stored.
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';

	let { value }: { value: string } = $props();
	let copied = $state(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			copied = true;
		} catch {
			/* not allowed here: the key is on screen to copy by hand */
		}
	}

	function download() {
		const text = `${m.common_app_name()}\n${m.vault_key_title()}\n\n${value}\n\n${m.vault_key_warn()}\n`;
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
		a.download = 'recovery-key.txt';
		a.click();
		URL.revokeObjectURL(a.href);
	}
</script>

<div class="key-block">
	<p class="key" data-testid="recovery-key"><span>{value}</span></p>
	<div class="actions">
		<button type="button" class="btn" onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={16} />{copied ? m.vault_key_copied() : m.vault_key_copy()}</button>
		<button type="button" class="btn" onclick={download}><Icon name="import" size={16} />{m.vault_key_download()}</button>
	</div>
</div>

<style>
	.key-block {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.key {
		margin: 0;
		padding: 14px 16px;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		background: var(--bg);
		font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
		font-size: 15px;
		line-height: 1.6;
		letter-spacing: 0.06em;
		text-align: center;
		user-select: all;
	}
	/* wide enough for four groups and no more, so the key breaks into two even rows */
	.key span {
		display: inline-block;
		width: calc(20.5 * (1ch + 0.06em));
		max-width: 100%;
		overflow-wrap: anywhere; /* only if a very narrow screen can't fit four groups */
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>

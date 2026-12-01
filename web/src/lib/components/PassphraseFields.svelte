<script lang="ts">
	// A new passphrase, typed or generated. `ok` says whether it can be used. A generated one is
	// shown in full, so it needs no second typing; editing it brings the confirm field back.
	import { m } from '#lib/paraglide/messages.js';
	import { generatePassphrase, MIN_PASSPHRASE, strength } from '#lib/vault.js';
	import Icon from './Icon.svelte';

	let { value = $bindable(''), ok = $bindable(false), label = m.vault_pass() }: { value?: string; ok?: boolean; label?: string } = $props();
	const id = $props.id();

	let again = $state('');
	let shown = $state(false);
	let generated = $state(false);
	let copied = $state(false);
	const score = $derived(strength(value));
	const labels = [m.vault_strength_0, m.vault_strength_1, m.vault_strength_2, m.vault_strength_3, m.vault_strength_4];
	const mismatch = $derived(!generated && again !== '' && again !== value);
	$effect(() => {
		ok = score > 0 && (generated || value === again);
	});

	async function generate() {
		const { WORDS } = await import('#lib/wordlist.js'); // about 8 KB, fetched only when asked for
		value = generatePassphrase(WORDS);
		generated = shown = true;
		copied = false;
		again = '';
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			copied = true;
		} catch {
			/* not allowed here: it is on screen to copy by hand */
		}
	}
</script>

<div class="fields">
	<div class="field">
		<label class="label" for={id}>{label}</label>
		<div class="control">
			<input
				{id}
				class="input"
				type={shown ? 'text' : 'password'}
				bind:value
				oninput={() => ((generated = false), (copied = false))}
				autocomplete="new-password"
				autocapitalize="none"
				spellcheck="false"
				required
				minlength={MIN_PASSPHRASE}
			/>
			<button type="button" class="reveal" aria-pressed={shown} aria-label={m.vault_pass_toggle()} onclick={() => (shown = !shown)}>
				{shown ? m.vault_pass_hide() : m.vault_pass_show()}
			</button>
		</div>
		<div class="meter" aria-live="polite">
			<span class="bars" aria-hidden="true">
				{#each [1, 2, 3, 4] as n (n)}<i class:on={score >= n} data-score={score}></i>{/each}
			</span>
			<span class="note">{value ? (score === 0 ? m.vault_pass_short({ count: MIN_PASSPHRASE }) : labels[score]()) : m.vault_pass_help({ count: MIN_PASSPHRASE })}</span>
		</div>
	</div>

	<div class="tools">
		<button type="button" class="btn" onclick={generate}><Icon name="dice" size={16} />{generated ? m.vault_generate_again() : m.vault_generate()}</button>
		{#if generated}
			<button type="button" class="btn btn-ghost" onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={16} />{copied ? m.vault_key_copied() : m.vault_key_copy()}</button>
		{/if}
	</div>
	{#if generated}<p class="hint">{m.vault_generated_hint()}</p>{/if}

	{#if !generated}
		<div class="field">
			<label class="label" for="{id}-again">{m.vault_pass_confirm()}</label>
			<input id="{id}-again" class="input" type={shown ? 'text' : 'password'} bind:value={again} autocomplete="new-password" autocapitalize="none" spellcheck="false" required />
			{#if mismatch}<p class="err" role="alert">{m.vault_pass_mismatch()}</p>{/if}
		</div>
	{/if}
</div>

<style>
	.fields {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.control {
		position: relative;
	}
	.control .input {
		padding-right: 64px;
	}
	.reveal {
		position: absolute;
		top: 50%;
		right: 6px;
		transform: translateY(-50%);
		padding: 4px 8px;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--muted);
		font: inherit;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
		transition: color 0.15s ease-out;
	}
	.reveal:hover {
		color: var(--text);
	}
	.reveal:focus-visible {
		outline: 2px solid var(--accent-text);
		outline-offset: 1px;
	}
	.meter {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 18px;
		font-size: 12.5px;
		color: var(--muted);
	}
	.bars {
		display: flex;
		flex: none;
		gap: 3px;
	}
	.bars i {
		width: 22px;
		height: 4px;
		border-radius: 2px;
		background: var(--line-strong);
		transition: background-color 0.15s ease-out;
	}
	.bars i.on {
		background: var(--accent-text); /* the same lime on dark, a readable green on light */
	}
	.bars i.on[data-score='1'] {
		background: var(--danger);
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: -4px;
	}
	.hint {
		margin: -8px 0 0;
		color: var(--muted);
		font-size: 12.5px;
	}
	.err {
		margin: 0;
		color: var(--danger);
		font-size: 13.5px;
	}
</style>

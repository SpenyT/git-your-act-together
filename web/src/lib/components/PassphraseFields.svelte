<script lang="ts">
	// A new passphrase typed twice, with a strength bar. `ok` says whether it can be used.
	import { m } from '#lib/paraglide/messages.js';
	import { MIN_PASSPHRASE, strength } from '#lib/vault.js';

	let { value = $bindable(''), ok = $bindable(false), label = m.vault_pass() }: { value?: string; ok?: boolean; label?: string } = $props();
	let again = $state('');
	const score = $derived(strength(value));
	const labels = [m.vault_strength_0, m.vault_strength_1, m.vault_strength_2, m.vault_strength_3, m.vault_strength_4];
	const mismatch = $derived(again !== '' && again !== value);
	$effect(() => {
		ok = score > 0 && value === again;
	});
</script>

<label class="field">
	<span class="label">{label}</span>
	<input class="input" type="password" bind:value autocomplete="new-password" required minlength={MIN_PASSPHRASE} />
</label>
<div class="meter" aria-live="polite">
	<span class="bars" aria-hidden="true">
		{#each [1, 2, 3, 4] as n (n)}<i class:on={score >= n} data-score={score}></i>{/each}
	</span>
	<span class="note">{value ? (score === 0 ? m.vault_pass_short({ count: MIN_PASSPHRASE }) : labels[score]()) : m.vault_pass_help({ count: MIN_PASSPHRASE })}</span>
</div>
<label class="field">
	<span class="label">{m.vault_pass_confirm()}</span>
	<input class="input" type="password" bind:value={again} autocomplete="new-password" required />
</label>
{#if mismatch}<p class="err" role="alert">{m.vault_pass_mismatch()}</p>{/if}

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 5px;
		margin-bottom: 10px;
	}
	.meter {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: -2px 0 12px;
		font-size: 12.5px;
		color: var(--muted);
	}
	.bars {
		display: flex;
		gap: 3px;
	}
	.bars i {
		width: 26px;
		height: 4px;
		border-radius: 2px;
		background: var(--line-strong);
	}
	.bars i.on {
		background: var(--accent);
	}
	.bars i.on[data-score='1'] {
		background: var(--danger);
	}
	.err {
		margin: 0 0 10px;
		color: var(--danger);
		font-size: 13.5px;
	}
</style>

<script lang="ts">
	import { ui } from '#lib/state/ui.svelte.js';
	import FormSheet from './FormSheet.svelte';

	// The one question before a drastic step (a delete), opened through ui.confirm. Mounted once in the app shell.
	const ask = $derived(ui.confirm);
</script>

{#if ask}
	<FormSheet bind:open={() => !!ui.confirm, (v) => void (v || (ui.confirm = null))} title={ask.title} okLabel={ask.ok} danger onsave={ask.run}>
		{#each ask.body as line, i (i)}<p class="line">{line}</p>{/each}
	</FormSheet>
{/if}

<style>
	.line {
		margin: 0 0 8px;
		color: var(--muted);
	}
	.line:last-child {
		margin-bottom: 0;
	}
</style>

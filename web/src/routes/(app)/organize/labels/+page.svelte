<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import LabelChip from '#lib/components/LabelChip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import { labelName } from '#lib/labels.js';
	import { smoothHeight } from '#lib/animate.js';
</script>

<svelte:head><title>{m.labels_title()} · {m.nav_organize()}</title></svelte:head>

<div class="app-page">
	<h1>{m.nav_organize()}</h1>

	<div class="cards" use:smoothHeight>
		<section class="card" aria-labelledby="labels-h" use:smoothHeight={{ clip: true }}>
			<div class="card-h">
				<h2 id="labels-h">{m.labels_title()}</h2>
				<span class="end"
					><span class="meta">{data.labels.length}</span>
					<Tooltip text={m.label_new_title()}><button class="btn btn-ghost icon-btn" aria-label={m.label_new_title()} onclick={() => (ui.label = {})}><Icon name="plus" size={16} /></button></Tooltip
				></span>
			</div>
			<p class="help">{m.labels_help()}</p>
			<ul class="list">
				{#each data.labels as l (l.id)}
					<li>
						<span class="code"><LabelChip label={l} /></span>
						<button class="v edit" aria-label={m.label_edit_name({ name: labelName(l) })} onclick={() => (ui.label = { id: l.id })}
							>{l.note ?? ''} <small>{m.set_item_count({ count: data.itemLabels.filter((x) => x.label_id === l.id).length })}</small></button
						>
						<span></span>
					</li>
				{/each}
			</ul>
		</section>
	</div>
</div>

<style>
	.app-page {
		--page-w: 760px;
	}
	.cards {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	@media (min-width: 900px) {
		.cards {
			gap: 20px;
		}
	}
	.help {
		margin: -6px 0 14px;
		color: var(--muted);
		max-width: 62ch;
	}
	.list {
		list-style: none;
		margin: 14px 0 0;
		padding: 0;
	}
	.list li {
		/* a sub-project sits in under the one it belongs to */
		padding-inline-start: calc(var(--depth, 0) * 20px);
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 12px;
		align-items: center;
		min-height: 46px;
		border-top: 1px solid var(--line);
	}
	.v {
		color: var(--muted);
	}
	/* same hierarchy as the dashboard: code bold, name muted */
	.code :global(.tag) {
		color: var(--text);
		font-size: 13.5px;
		font-weight: 600;
	}
	.edit {
		min-height: 46px;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.edit:hover {
		color: var(--text);
	}
	.end {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.v small {
		margin-left: 6px;
		font-size: 12.5px;
		color: var(--faint);
		white-space: nowrap;
	}
</style>

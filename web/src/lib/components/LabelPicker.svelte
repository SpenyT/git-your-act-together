<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data, MAX_LABELS, type LabelPick } from '#lib/state/data.svelte.js';
	import { labelName } from '#lib/labels.js';
	import Icon from '#lib/components/Icon.svelte';
	import LabelChip from '#lib/components/LabelChip.svelte';
	import { ui } from '#lib/state/ui.svelte.js';
	import Select from './Select.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';

	// The labels on one item or project: each can apply inside too (cascade). `onchange` fires on every change.
	let { value = $bindable([]), onchange }: { value?: LabelPick[]; onchange?: (v: LabelPick[]) => void } = $props();

	const NEW = '__new';
	const available = $derived(data.labels.filter((l) => !value.some((p) => p.label_id === l.id)));

	function set(next: LabelPick[]) {
		value = next;
		onchange?.(next);
	}
	const add = (label_id: string) => value.length < MAX_LABELS && set([...value, { label_id, cascade: true }]);

	// the list is a menu: picking adds a label (or opens the label form), and it goes back to its prompt
	let choice = $state('');
	function pick(v: string) {
		choice = '';
		if (v === NEW) ui.label = { oncreated: add };
		else if (v) add(v);
	}
</script>

<div class="picker">
	{#each value as p (p.label_id)}
		{@const l = data.labelById.get(p.label_id)}
		{#if l}
			<span class="pick">
				<LabelChip label={l} />
				<Tooltip text={m.label_cascade_tip()}><label class="casc">
					<input
						type="checkbox"
						checked={p.cascade}
						aria-label={`${m.label_cascade()}: ${labelName(l)}`}
						onchange={() => set(value.map((q) => (q.label_id === p.label_id ? { ...q, cascade: !q.cascade } : q)))}
					/>
					{m.label_cascade()}
				</label></Tooltip>
				<button type="button" class="mini" aria-label={m.label_remove({ name: labelName(l) })} onclick={() => set(value.filter((q) => q.label_id !== p.label_id))}
					><Icon name="x" size={12} /></button
				>
			</span>
		{/if}
	{/each}
	{#if value.length < MAX_LABELS}
		<span class="add">
			<Select
				bind:value={choice}
				ariaLabel={m.label_add()}
				onchange={pick}
				options={[{ value: '', label: m.label_add(), disabled: true }, ...available.map((l) => ({ value: l.id, label: labelName(l) })), { value: NEW, label: m.label_new() }]}
			/>
		</span>
	{/if}
</div>

<style>
	.picker {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.pick {
		display: inline-flex;
		align-items: center;
		gap: 2px;
	}
	.mini {
		display: inline-grid;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--faint);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.mini:hover {
		background: var(--line);
		color: var(--text);
	}
	.casc {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		margin: 0 4px;
		color: var(--muted);
		font-size: 12.5px;
		white-space: nowrap;
		cursor: pointer;
	}
	.casc input {
		margin: 0;
		accent-color: var(--accent-fill);
	}
	.add {
		min-width: 150px;
	}
</style>

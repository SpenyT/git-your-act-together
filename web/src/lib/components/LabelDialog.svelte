<script lang="ts">
	import { askRemove } from '#lib/state/remove.js';
	import type { Row } from '#lib/supabase.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data, LABEL_LIMITS, PALETTE } from '#lib/state/data.svelte.js';
	import { labelName } from '#lib/labels.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import FormSheet from '#lib/components/FormSheet.svelte';
	import ColorPick from '#lib/components/ColorPick.svelte';

	// Make a label of one's own or edit one (A built-in label keeps its name). Mounted once, in the app
	// layout, so it is never inside another form; `ui.label` opens it.
	const label = $derived<Row<'labels'> | undefined>(ui.label?.id ? data.labelById.get(ui.label.id) : undefined);
	let open = $derived(!!ui.label);
	const onclose = (o: boolean) => !o && (ui.label = null);

	let name = $state('');
	let color = $state('');
	let note = $state('');

	const builtin = $derived(!!label?.key);
	const clash = $derived(!builtin && data.labels.some((l) => l.id !== label?.id && labelName(l).toLowerCase() === name.trim().toLowerCase()));

	function reset() {
		name = label?.name ?? '';
		color = (label?.color ?? PALETTE[data.labels.length % PALETTE.length]).toLowerCase();
		note = label?.note ?? '';
	}

	function save() {
		if (label) void data.updateLabel(label.id, { name, color, note });
		else ui.label?.oncreated?.(data.addLabel({ name, color, note }));
	}

	function remove() {
		if (!label) return;
		const id = label.id;
		ui.label = null;
		askRemove({ labels: [id] });
	}
</script>

<FormSheet bind:open={() => open, onclose} title={label ? m.label_edit() : m.label_new_title()} ok={builtin || (!!name.trim() && !clash)} onopen={reset} onsave={save}>
	{#if builtin && label}
		<p class="help">{labelName(label)}: {m.label_builtin()}</p>
	{:else}
		<label class="field">
			<span class="label">{m.label_name()}</span>
			<input class="input" bind:value={name} required maxlength={LABEL_LIMITS.name} autocomplete="off" aria-invalid={clash} />
			{#if clash}<span class="err" role="alert">{m.label_name_taken()}</span>{/if}
		</label>
	{/if}
	<ColorPick bind:value={color} />
	<label class="field">
		<span class="label">{m.proj_note()}</span>
		<textarea class="input" bind:value={note} rows="3" maxlength={LABEL_LIMITS.note} placeholder={m.label_note_ph()}></textarea>
	</label>
	{#snippet extra()}
		{#if label && !builtin}<button type="button" class="btn btn-ghost danger" onclick={remove}>{m.common_delete()}</button>{/if}
	{/snippet}
</FormSheet>

<style>
	.help {
		margin: 0;
		color: var(--muted);
		font-size: 13px;
	}
	.danger {
		color: var(--danger);
	}
</style>

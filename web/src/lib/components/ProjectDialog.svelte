<script lang="ts">
	import type { Row } from '#lib/supabase.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data, PALETTE, PROJECT_LIMITS, type LabelPick } from '#lib/state/data.svelte.js';
	import { projectColor } from '#lib/color.js';
	import FormSheet from '#lib/components/FormSheet.svelte';
	import ColorPick from '#lib/components/ColorPick.svelte';
	import LabelPicker from '#lib/components/LabelPicker.svelte';

	// Create a project (project = undefined) or edit one: code, name, colour, note and labels.
	let { open = $bindable(false), project }: { open?: boolean; project?: Row<'projects'> } = $props();

	let code = $state('');
	let name = $state('');
	let color = $state('');
	let note = $state('');
	let labels = $state<LabelPick[]>([]);

	const clash = $derived(data.projects.some((p) => p.id !== project?.id && p.code.trim().toLowerCase() === code.trim().toLowerCase()));

	function reset() {
		code = project?.code ?? '';
		name = project?.name ?? '';
		color = (project ? projectColor(project.color) : PALETTE[data.projects.length % PALETTE.length]).toLowerCase();
		note = project?.note ?? '';
		labels = project ? data.ownLabels(project.id) : [];
	}

	function save() {
		const fields = { code: code.trim(), name: name.trim() || code.trim(), color, note };
		const id = project?.id ?? crypto.randomUUID();
		if (project) void data.updateProject(id, fields);
		else void data.addProjects([{ id, ...fields }]);
		if (JSON.stringify(labels) !== JSON.stringify(project ? data.ownLabels(id) : [])) void data.setLabels({ project: id }, labels);
	}
</script>

<FormSheet bind:open title={project ? m.proj_edit() : m.proj_new()} ok={!clash && !!code.trim()} onopen={reset} onsave={save}>
	<label class="field">
		<span class="label">{m.item_project_code()}</span>
		<input class="input" bind:value={code} required maxlength={PROJECT_LIMITS.code} placeholder="MATH 221" autocomplete="off" aria-invalid={clash} />
		{#if clash}<span class="err" role="alert">{m.proj_code_taken()}</span>{/if}
	</label>
	<label class="field">
		<span class="label">{m.item_project_name()}</span>
		<input class="input" bind:value={name} maxlength={PROJECT_LIMITS.name} placeholder={m.item_project_name_placeholder()} autocomplete="off" />
	</label>
	<ColorPick bind:value={color} />
	<div class="field">
		<span class="label">{m.ticket_labels()}</span>
		<LabelPicker bind:value={labels} />
	</div>
	<label class="field">
		<span class="label">{m.proj_note()}</span>
		<textarea class="input" bind:value={note} rows="4" maxlength={PROJECT_LIMITS.note} placeholder={m.proj_note_placeholder()}></textarea>
	</label>
</FormSheet>

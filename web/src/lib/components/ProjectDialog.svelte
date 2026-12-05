<script lang="ts">
	import type { Row } from '#lib/supabase.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data, PALETTE, PROJECT_LIMITS, type LabelPick } from '#lib/state/data.svelte.js';
	import { projectColor } from '#lib/color.js';
	import FormSheet from '#lib/components/FormSheet.svelte';
	import ColorPick from '#lib/components/ColorPick.svelte';
	import LabelPicker from '#lib/components/LabelPicker.svelte';
	import Select from '#lib/components/Select.svelte';
	import { projectOptions } from '#lib/projects.js';
	import { target, waiter } from '#lib/deps.js';
	import Icon from '#lib/components/Icon.svelte';

	// Create a project (project = undefined) or edit one: code, name, colour, note, labels, the project
	// it sits in, and what it waits on (every item inside it then waits too).
	let { open = $bindable(false), project }: { open?: boolean; project?: Row<'projects'> } = $props();

	let code = $state('');
	let name = $state('');
	let color = $state('');
	let note = $state('');
	let labels = $state<LabelPick[]>([]);
	let parent = $state('');
	let waits = $state<string[]>([]);

	// a code names a project among its siblings
	const clash = $derived(
		data.projects.some((p) => p.id !== project?.id && (p.parent_id ?? '') === parent && p.code.trim().toLowerCase() === code.trim().toLowerCase())
	);
	// where it can go: not inside itself, and no deeper than three levels
	const parents = $derived(projectOptions(data.projects, parent).filter((o) => !data.ws.canNestProject(project?.id ?? null, o.value)));
	// what it could wait on: open items and projects the engine allows (nothing inside it, nothing that makes a loop)
	const waitItems = $derived.by(() => {
		const refused = project ? data.ws.notWaitable(project.id) : null;
		return data.items.filter((i) => !i.done_at && !waits.includes(i.id) && !refused?.has(i.id));
	});
	const waitProjects = $derived(data.waitableProjects(project?.id ?? null, waits, project ? null : parent).filter(({ project: p }) => p.id !== project?.id));
	/** What waits on it (read only: change it from there). */
	const unblocks = $derived(project ? data.deps.filter((d) => target(d) === project.id).map((d) => data.nameOf(waiter(d))) : []);

	function reset() {
		code = project?.code ?? '';
		name = project?.name ?? '';
		color = (project ? projectColor(project.color) : PALETTE[data.projects.length % PALETTE.length]).toLowerCase();
		note = project?.note ?? '';
		labels = project ? data.ownLabels(project.id) : [];
		parent = project?.parent_id ?? '';
		waits = project ? data.waitsOf(project.id) : [];
	}

	function save() {
		const fields = { code: code.trim(), name: name.trim() || code.trim(), color, note, parent_id: parent || null };
		const id = project?.id ?? crypto.randomUUID();
		if (project) void data.updateProject(id, fields);
		else void data.addProjects([{ id, ...fields }]);
		if (JSON.stringify(labels) !== JSON.stringify(project ? data.ownLabels(id) : [])) void data.setLabels({ project: id }, labels);
		const had = project ? data.waitsOf(id) : [];
		for (const w of had.filter((w) => !waits.includes(w))) void data.removeDep(id, w);
		for (const w of waits.filter((w) => !had.includes(w))) void data.addDep(id, w);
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
	<div class="field">
		<span class="label">{m.proj_parent()}</span>
		<Select bind:value={parent} ariaLabel={m.proj_parent()} options={[{ value: '', label: m.proj_parent_none() }, ...parents]} />
	</div>
	<ColorPick bind:value={color} />
	<div class="field">
		<span class="label">{m.ticket_labels()}</span>
		<LabelPicker bind:value={labels} />
	</div>
	<fieldset class="field">
		<legend class="label">{m.item_waits()}</legend>
		{#if waits.length}
			<ul class="chips">
				{#each waits as w (w)}
					<li>
						<span>{data.nameOf(w)}</span>
						<button type="button" class="x" aria-label={m.item_waits_remove({ title: data.nameOf(w) })} onclick={() => (waits = waits.filter((x) => x !== w))}><Icon name="x" size={12} /></button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="hint">{m.proj_waits_none()}</p>
		{/if}
		{#if waitItems.length || waitProjects.length}
			<Select
				value=""
				ariaLabel={m.item_waits_add()}
				onchange={(v) => v && (waits = [...waits, v])}
				options={[
					{ value: '', label: m.item_waits_add(), disabled: true },
					...waitItems.map((c) => ({ value: c.id, label: c.title, project: data.projectById.get(c.project_id), group: m.wait_group_items() })),
					...waitProjects.map(({ project: p, depth }) => ({ value: p.id, label: p.name, project: p, depth, group: m.wait_group_projects() }))
				]}
			/>
		{/if}
		{#if unblocks.length}<p class="hint">{m.proj_unblocks({ names: unblocks.join(', ') })}</p>{/if}
	</fieldset>
	<label class="field">
		<span class="label">{m.proj_note()}</span>
		<textarea class="input" bind:value={note} rows="4" maxlength={PROJECT_LIMITS.note} placeholder={m.proj_note_placeholder()}></textarea>
	</label>
</FormSheet>

<style>
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
		min-width: 0;
	}
	.hint {
		margin: 0;
		color: var(--muted);
		font-size: 13px;
	}
	.chips {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.chips li {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		max-width: 100%;
		padding: 3px 4px 3px 10px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: var(--bg);
		font-size: 13px;
	}
	.chips li span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.x {
		display: inline-flex;
		padding: 4px;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	.x:hover {
		background: var(--hover);
		color: var(--text);
	}
</style>

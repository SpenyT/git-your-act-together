<script lang="ts" module>
	import type { Row } from '#lib/supabase.js';
	import { data, PALETTE, PROJECT_LIMITS, type LabelPick } from '#lib/state/data.svelte.js';
	import { projectColor } from '#lib/color.js';

	export type DraftItem = { title: string; due: string; hours: string };
	/** What the form holds: the project's fields, and for a new one the items to make with it. */
	export type Draft = { code: string; name: string; color: string; note: string; labels: LabelPick[]; parent: string; waits: string[]; items: DraftItem[] };

	const blank = (): DraftItem => ({ title: '', due: '', hours: '' });

	/** A fresh form: on a project to edit, or a new one (maybe inside `parent`, maybe with a code already typed). */
	export function draftOf(project?: Row<'projects'>, seed: { parent?: string | null; code?: string } = {}): Draft {
		const inside = seed.parent ? data.projectById.get(seed.parent) : undefined;
		return {
			code: project?.code ?? seed.code ?? '',
			name: project?.name ?? '',
			color: (project ? projectColor(project.color) : (inside?.color ?? PALETTE[data.projects.length % PALETTE.length])).toLowerCase(),
			note: project?.note ?? '',
			labels: project ? data.ownLabels(project.id) : [],
			parent: project?.parent_id ?? seed.parent ?? '',
			waits: project ? data.waitsOf(project.id) : [],
			items: [blank()]
		};
	}

	/** The modal hands what was typed to the full page when it is expanded. */
	export const carried: { draft: Draft | null } = { draft: null };

	/** A code names a project among its siblings, whatever the case. */
	export function clashes(d: Draft, self?: string) {
		const code = d.code.trim().toLowerCase();
		return data.projects.some((p) => p.id !== self && (p.parent_id ?? '') === d.parent && p.code.trim().toLowerCase() === code);
	}

	/** One row of the items table as an item of `project`: due at the end of its day, 2 hours when left blank. */
	export function itemInput(project: string, i: DraftItem) {
		return {
			project_id: project,
			title: i.title.trim(),
			due_at: i.due ? new Date(`${i.due}T23:59`).toISOString() : null,
			est_minutes: Math.round((Number(i.hours) || 2) * 60), // the item sheet's default too
			difficulty: 3,
			kind: 'assignment' as const
		};
	}

	/** Write the draft: create or update the project, its labels and waits, then its new items. Returns its id. */
	export function saveDraft(d: Draft, project?: Row<'projects'>) {
		const fields = { code: d.code.trim(), name: d.name.trim() || d.code.trim(), color: d.color, note: d.note, parent_id: d.parent || null };
		const id = project?.id ?? crypto.randomUUID();
		if (project) void data.updateProject(id, fields);
		else void data.addProjects([{ id, ...fields }]);
		if (JSON.stringify(d.labels) !== JSON.stringify(project ? data.ownLabels(id) : [])) void data.setLabels({ project: id }, d.labels);
		const had = project ? data.waitsOf(id) : [];
		for (const w of had.filter((w) => !d.waits.includes(w))) void data.removeDep(id, w);
		for (const w of d.waits.filter((w) => !had.includes(w))) void data.addDep(id, w);
		const items = d.items.filter((i) => i.title.trim());
		if (!project && items.length)
			void data.addItems(items.map((i) => itemInput(id, i)));
		return id;
	}
</script>

<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import ColorPick from '#lib/components/ColorPick.svelte';
	import LabelPicker from '#lib/components/LabelPicker.svelte';
	import Select from '#lib/components/Select.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { projectOptions } from '#lib/projects.js';
	import { target, waiter } from '#lib/deps.js';

	// One form for a project, in the modal and on the page: the essentials, the rest behind More, and for a new
	// project the items to make with it (title, due date, hours; a blank row is always waiting at the end).
	let { draft = $bindable(), project }: { draft: Draft; project?: Row<'projects'> } = $props();

	const clash = $derived(clashes(draft, project?.id));
	// where it can go: not inside itself, and no deeper than three levels
	const parents = $derived(projectOptions(data.projects, draft.parent).filter((o) => !data.ws.canNestProject(project?.id ?? null, o.value)));
	// what it could wait on: open items and projects the engine allows (nothing inside it, nothing that makes a loop)
	const waitItems = $derived.by(() => {
		const refused = project ? data.ws.notWaitable(project.id) : null;
		return data.items.filter((i) => !i.done_at && !draft.waits.includes(i.id) && !refused?.has(i.id));
	});
	const waitProjects = $derived(data.waitableProjects(project?.id ?? null, draft.waits, project ? null : draft.parent).filter(({ project: p }) => p.id !== project?.id));
	/** What waits on it (read only: change it from there). */
	const unblocks = $derived(project ? data.deps.filter((d) => target(d) === project.id).map((d) => data.nameOf(waiter(d))) : []);
	// More starts open when something behind it is already set
	const more = $derived(draft.labels.length > 0 || draft.waits.length > 0 || !!draft.note);

	/** Typing in the last row opens the next one. */
	function grow() {
		if (draft.items.at(-1)?.title) draft.items.push(blank());
	}
</script>

<div class="form">
	<div class="pair">
		<label class="field">
			<span class="label">{m.item_project_code()}</span>
			<input class="input" bind:value={draft.code} required maxlength={PROJECT_LIMITS.code} placeholder="MATH 221" autocomplete="off" aria-invalid={clash} />
		</label>
		<label class="field">
			<span class="label">{m.item_project_name()}</span>
			<input class="input" bind:value={draft.name} maxlength={PROJECT_LIMITS.name} placeholder={m.item_project_name_placeholder()} autocomplete="off" />
		</label>
		{#if clash}<span class="err" role="alert">{m.proj_code_taken()}</span>{/if}
	</div>
	<ColorPick bind:value={draft.color} />
	<div class="field">
		<span class="label">{m.proj_parent()}</span>
		<Select bind:value={draft.parent} ariaLabel={m.proj_parent()} options={[{ value: '', label: m.proj_parent_none() }, ...parents]} />
	</div>

	{#if !project}
		<fieldset class="field">
			<legend class="label">{m.proj_items()}</legend>
			<!-- one grid for the whole table: every row's fields line up with the heads and with each other -->
			<div class="items" oninput={grow}>
				<span class="head">{m.item_title()}</span><span class="head">{m.proj_item_due()}</span><span class="head end">{m.proj_item_hours()}</span><span></span>
				{#each draft.items as it, i (it)}
					{@const last = i === draft.items.length - 1}
					<input class="input" bind:value={it.title} maxlength="300" placeholder={last ? m.proj_item_new() : ''} aria-label={m.item_title()} autocomplete="off" />
					<input class="input" type="date" bind:value={it.due} aria-label={m.proj_item_due()} />
					<input class="input num" type="number" min="0.25" max="200" step="0.25" bind:value={it.hours} placeholder="2" aria-label={m.proj_item_hours()} />
					{#if last}<span></span>{:else}<button type="button" class="x" aria-label={m.proj_item_remove({ title: it.title })} onclick={() => draft.items.splice(i, 1)}><Icon name="x" size={14} /></button>{/if}
				{/each}
			</div>
		</fieldset>
	{/if}

	<details class="more" open={more}>
		<summary><Icon name="right" size={14} />{m.proj_more()}</summary>
		<div class="field">
			<span class="label">{m.ticket_labels()}</span>
			<LabelPicker bind:value={draft.labels} />
		</div>
		<fieldset class="field">
			<legend class="label">{m.item_waits()}</legend>
			{#if draft.waits.length}
				<ul class="chips">
					{#each draft.waits as w (w)}
						<li>
							<span>{data.nameOf(w)}</span>
							<button type="button" class="x" aria-label={m.item_waits_remove({ title: data.nameOf(w) })} onclick={() => (draft.waits = draft.waits.filter((x) => x !== w))}><Icon name="x" size={12} /></button>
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
					onchange={(v) => v && (draft.waits = [...draft.waits, v])}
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
			<textarea class="input" bind:value={draft.note} rows="4" maxlength={PROJECT_LIMITS.note} placeholder={m.proj_note_placeholder()}></textarea>
		</label>
	</details>
</div>

<style>
	/* the same fields in the modal and on the page */
	.form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.form :global(.field) {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0;
		border: 0;
		min-width: 0;
	}
	.form :global(textarea) {
		resize: vertical;
		font: inherit;
	}
	.err {
		grid-column: 1 / -1;
		color: var(--danger);
		font-size: 12.5px;
	}
	.pair {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
		gap: 10px;
	}
	.items {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 9.5rem 4.5rem 28px;
		gap: 6px;
		align-items: center;
	}
	.head {
		font-size: 12px;
		color: var(--faint);
	}
	.end {
		text-align: end;
	}
	.items .input {
		min-width: 0;
		width: 100%;
		text-overflow: ellipsis; /* a long title ends in … while it is not being edited */
	}
	.items .num {
		text-align: end;
		font-variant-numeric: tabular-nums;
	}
	.more {
		border-top: 1px solid var(--line);
		padding-top: 10px;
	}
	.more > :global(.field) {
		margin-top: 14px;
	}
	summary {
		display: flex;
		align-items: center;
		gap: 6px;
		width: fit-content;
		color: var(--muted);
		font-size: 13px;
		cursor: pointer;
		list-style: none;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	.more[open] > summary :global(svg) {
		rotate: 90deg;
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
		display: inline-grid;
		place-items: center;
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

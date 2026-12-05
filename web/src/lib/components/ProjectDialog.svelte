<script lang="ts">
	import type { Row } from '#lib/supabase.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data, PALETTE, PROJECT_LIMITS } from '#lib/state/data.svelte.js';
	import { projectColor } from '#lib/color.js';
	import Icon from '#lib/components/Icon.svelte';

	// Create a project (project = undefined) or edit one: code, name, colour, note.
	let { open = $bindable(false), project }: { open?: boolean; project?: Row<'projects'> } = $props();

	let dialog: HTMLDialogElement;
	let code = $state('');
	let name = $state('');
	const SWATCHES = PALETTE.map((c) => c.toLowerCase());
	let color = $state(SWATCHES[0]);
	let note = $state('');

	const clash = $derived(data.projects.some((p) => p.id !== project?.id && p.code.trim().toLowerCase() === code.trim().toLowerCase()));

	$effect(() => {
		if (open && !dialog.open) {
			code = project?.code ?? '';
			name = project?.name ?? '';
			color = (project ? projectColor(project.color) : SWATCHES[data.projects.length % SWATCHES.length]).toLowerCase();
			note = project?.note ?? '';
			dialog.showModal();
		} else if (!open && dialog.open) dialog.close();
	});

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (clash || !code.trim()) return;
		const fields = { code: code.trim(), name: name.trim() || code.trim(), color, note };
		if (project) void data.updateProject(project.id, fields);
		else void data.addProjects([fields]);
		open = false;
	}
</script>

<dialog bind:this={dialog} class="sheet" aria-labelledby="proj-h" onclose={() => (open = false)} onclick={(e) => e.target === dialog && (open = false)}>
	<form onsubmit={submit}>
		<header>
			<h2 id="proj-h">{project ? m.proj_edit() : m.proj_new()}</h2>
			<button type="button" class="btn btn-ghost icon-btn" aria-label={m.common_close()} onclick={() => (open = false)}><Icon name="x" size={16} /></button>
		</header>
		<div class="body">
			<label class="field">
				<span class="label">{m.item_project_code()}</span>
				<input class="input" bind:value={code} required maxlength={PROJECT_LIMITS.code} placeholder="MATH 221" autocomplete="off" aria-invalid={clash} />
				{#if clash}<span class="err" role="alert">{m.proj_code_taken()}</span>{/if}
			</label>
			<label class="field">
				<span class="label">{m.item_project_name()}</span>
				<input class="input" bind:value={name} maxlength={PROJECT_LIMITS.name} placeholder={m.item_project_name_placeholder()} autocomplete="off" />
			</label>
			<fieldset class="field">
				<legend class="label">{m.proj_color()}</legend>
				<div class="swatches">
					{#each SWATCHES as c (c)}
						<label class="sw" style="--c: {c}"><input type="radio" name="color" value={c} bind:group={color} aria-label={c} /></label>
					{/each}
					<label class="sw custom" title={m.proj_color_custom()} style="--c: {color}"><input type="color" bind:value={color} aria-label={m.proj_color_custom()} /></label>
				</div>
			</fieldset>
			<label class="field">
				<span class="label">{m.proj_note()}</span>
				<textarea class="input" bind:value={note} rows="4" maxlength={PROJECT_LIMITS.note} placeholder={m.proj_note_placeholder()}></textarea>
			</label>
		</div>
		<footer>
			<button type="button" class="btn btn-ghost" onclick={() => (open = false)}>{m.common_cancel()}</button>
			<button class="btn btn-primary" disabled={clash || !code.trim()}>{m.common_save()}</button>
		</footer>
	</form>
</dialog>

<style>
	.sheet {
		width: min(460px, 100%);
		max-width: 100%;
		margin: auto;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-pop);
	}
	.sheet::backdrop {
		background: var(--overlay);
	}
	header,
	footer {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 12px 12px 10px 18px;
	}
	header {
		border-bottom: 1px solid var(--line);
	}
	footer {
		justify-content: flex-end;
		gap: 8px;
		border-top: 1px solid var(--line);
	}
	h2 {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
	}
	.body {
		padding: 14px 18px 16px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0;
		border: 0;
		min-width: 0;
	}
	textarea {
		resize: vertical;
		font: inherit;
	}
	.err {
		color: var(--danger);
		font-size: 12.5px;
	}
	.swatches {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.sw {
		position: relative;
		width: 26px;
		height: 26px;
		border-radius: 7px;
		background: var(--c);
		cursor: pointer;
	}
	.sw input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.sw:has(input[type='radio']:checked),
	.sw:has(input:focus-visible) {
		outline: 2px solid var(--text);
		outline-offset: 2px;
	}
	.custom {
		background: conic-gradient(#f07ab0, #d9c27a, #3cc8c8, #6e8bff, #b18cff, #f07ab0);
	}
</style>

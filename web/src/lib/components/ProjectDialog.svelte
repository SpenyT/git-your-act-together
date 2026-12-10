<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import FormSheet from '#lib/components/FormSheet.svelte';
	import ProjectForm, { carried, clashes, draftOf, saveDraft, type Draft } from '#lib/components/ProjectForm.svelte';

	// The project form as a modal, mounted once in the app layout; `ui.project` opens it. Expand takes what was
	// typed to the full page (/organize/projects/new), the same form.
	const project = $derived(ui.project?.id ? data.projectById.get(ui.project.id) : undefined);
	let draft = $state<Draft | null>(null); // made when it opens

	function reset() {
		draft = draftOf(project, { parent: ui.project?.parent, code: ui.project?.code });
	}
	function save() {
		if (!draft) return;
		const done = ui.project?.oncreated;
		const id = saveDraft(draft, project);
		if (!project) done?.(id);
	}
	function expand() {
		carried.draft = draft;
		ui.project = null;
		void goto('/organize/projects/new');
	}
</script>

<FormSheet
	bind:open={() => !!ui.project, (o) => void (o || (ui.project = null))}
	title={project ? m.proj_edit() : m.proj_new()}
	okLabel={project ? undefined : m.proj_create()}
	ok={!!draft?.code.trim() && !clashes(draft, project?.id)}
	wide={!project}
	onexpand={project ? undefined : expand}
	onopen={() => untrack(reset)}
	onsave={save}
>
	{#if draft}<ProjectForm bind:draft {project} />{/if}
</FormSheet>

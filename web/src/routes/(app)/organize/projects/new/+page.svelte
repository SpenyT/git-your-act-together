<script lang="ts">
	import { goto } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import ProjectForm, { carried, clashes, draftOf, saveDraft, type Draft } from '#lib/components/ProjectForm.svelte';

	// The project form as a page of its own: what the modal's expand button opens, with what was typed there.
	let draft = $state<Draft>(carried.draft ?? draftOf());
	carried.draft = null;
	const ok = $derived(!!draft.code.trim() && !clashes(draft));

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!ok) return;
		void goto(data.projectHref(saveDraft(draft)));
	}
</script>

<svelte:head><title>{m.proj_new()} · {m.nav_organize()}</title></svelte:head>

<div class="app-page">
	<h1>{m.proj_new()}</h1>
	<form class="card" onsubmit={submit}>
		<ProjectForm bind:draft />
		<footer>
			<a class="btn btn-ghost" href="/organize/projects">{m.common_cancel()}</a>
			<button class="btn btn-primary" disabled={!ok}>{m.proj_create()}</button>
		</footer>
	</form>
</div>

<style>
	.app-page {
		--page-w: 720px;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	footer {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		padding-top: 14px;
		border-top: 1px solid var(--line);
	}
</style>

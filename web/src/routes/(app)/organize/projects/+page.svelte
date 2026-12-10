<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import ProjectTag from '#lib/components/ProjectTag.svelte';
	import ProjectDialog from '#lib/components/ProjectDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import { projectTree } from '#lib/projects.js';
	import { building, smoothHeight } from '#lib/animate.js';

	let editing = $state<{ open: boolean; id?: string }>({ open: false });
	const editingProject = $derived(editing.id ? data.projectById.get(editing.id) : undefined);
	/**
	 * The items in each project and the projects inside it (what deleting it takes with it), in one pass: each ticket
	 * counts for its project and every project above it. Asking the engine per row rebuilt the project tree each time.
	 */
	const counts = $derived.by(() => {
		const n = new Map<string, number>();
		for (const t of data.tickets) for (let p: string | null | undefined = t.project_id, d = 0; p && d < 32; p = data.projectById.get(p)?.parent_id, d++) n.set(p, (n.get(p) ?? 0) + 1);
		return n;
	});
	const itemCount = (projectId: string) => counts.get(projectId) ?? 0;
	// The rows that fill the window come with the page, the rest 20 a frame after: all 60 of a busy account in the task
	// that opened the page was one long task (4x CPU). Once all are built, the list is whole again, so a project added
	// later grows the card as before.
	const tree = $derived(projectTree(data.projects));
	let built = $state(Math.max(12, Math.ceil(innerHeight / 46))); // a row is 47px: the window's height in rows covers what shows
	let whole = $state(false);
	$effect(() => {
		if (whole) return;
		if (built >= tree.length) return void (whole = true);
		let t = 0;
		const f = requestAnimationFrame(() => (t = setTimeout(() => (building(), (built += 20)))));
		return () => (cancelAnimationFrame(f), clearTimeout(t));
	});
	const rows = $derived(whole ? tree : tree.slice(0, built));
	function removeProject(id: string, code: string) {
		const n = itemCount(id);
		if (confirm(n ? m.set_delete_project_items({ code, count: n }) : m.set_delete_project({ code }))) void data.deleteProject(id);
	}
</script>

<svelte:head><title>{m.projects_title()} · {m.nav_organize()}</title></svelte:head>

<div class="app-page">
	<h1>{m.nav_organize()}</h1>

	<div class="cards" use:smoothHeight>
		<section class="card" aria-labelledby="projects-h" use:smoothHeight={{ clip: true }}>
			<div class="card-h">
				<h2 id="projects-h">{m.projects_title()}</h2>
				<span class="end"
					><span class="meta">{data.projects.length}</span>
					<Tooltip text={m.proj_new()}><button class="btn btn-ghost icon-btn" aria-label={m.proj_new()} onclick={() => (editing = { open: true })}><Icon name="plus" size={16} /></button></Tooltip
				></span>
			</div>
			{#if data.projects.length}
				<ul class="list">
					{#each rows as { project: c, depth } (c.id)}
						<li style:--depth={depth || null}>
							<span class="code"><ProjectTag project={c} /></span>
							<button class="v edit" aria-label={m.proj_edit_code({ code: c.code })} onclick={() => (editing = { open: true, id: c.id })}
								>{c.name} <small>{m.set_item_count({ count: itemCount(c.id) })}</small></button
							>
							<button class="btn btn-ghost icon-btn" aria-label={m.set_delete_code({ code: c.code })} onclick={() => removeProject(c.id, c.code)}><Icon name="trash" size={16} /></button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="help">{m.set_projects_help()}</p>
			{/if}
		</section>

		<ProjectDialog bind:open={editing.open} project={editingProject} />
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

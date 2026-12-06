<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import ProjectTag from '#lib/components/ProjectTag.svelte';
	import ProjectDialog from '#lib/components/ProjectDialog.svelte';
	import LabelChip from '#lib/components/LabelChip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import { labelName } from '#lib/labels.js';
	import { projectTree } from '#lib/projects.js';
	import { smoothHeight } from '#lib/animate.js';
	import { page } from '$app/state';

	// A link from the search lands on its card; the data may still be arriving, so land again once it has settled.
	$effect(() => {
		const el = document.getElementById(page.url.hash.slice(1));
		if (!el?.id.startsWith('org-')) return;
		const go = () => el.scrollIntoView({ block: 'start', behavior: 'auto' });
		go();
		const t = setTimeout(go, 420);
		return () => clearTimeout(t);
	});

	let editing = $state<{ open: boolean; id?: string }>({ open: false });
	const editingProject = $derived(editing.id ? data.projectById.get(editing.id) : undefined);
	/** The items in a project and the projects inside it: what deleting it takes with it. */
	const itemCount = (projectId: string) => {
		const inside = new Set(data.ws.projectSubtree(projectId));
		return data.tickets.filter((i) => inside.has(i.project_id ?? '')).length;
	};
	function removeProject(id: string, code: string) {
		const n = itemCount(id);
		if (confirm(n ? m.set_delete_project_items({ code, count: n }) : m.set_delete_project({ code }))) void data.deleteProject(id);
	}
</script>

<svelte:head><title>{m.org_title()}</title></svelte:head>

<div class="app-page">
	<h1>{m.nav_organize()}</h1>

	<div class="cards" use:smoothHeight>
		<section id="org-projects" class="card" aria-labelledby="projects-h" use:smoothHeight={{ clip: true }}>
			<div class="card-h">
				<h2 id="projects-h">{m.projects_title()}</h2>
				<span class="end"
					><span class="meta">{data.projects.length}</span>
					<Tooltip text={m.proj_new()}><button class="btn btn-ghost icon-btn" aria-label={m.proj_new()} onclick={() => (editing = { open: true })}><Icon name="plus" size={16} /></button></Tooltip
				></span>
			</div>
			{#if data.projects.length}
				<ul class="list">
					{#each projectTree(data.projects) as { project: c, depth } (c.id)}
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

		<section id="org-labels" class="card" aria-labelledby="labels-h" use:smoothHeight={{ clip: true }}>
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
	section[id] {
		scroll-margin-top: 72px;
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

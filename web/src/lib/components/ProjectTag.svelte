<script lang="ts">
	import type { Row } from '#lib/supabase.js';
	import { projectColor } from '#lib/color.js';

	// Colour dot plus the project code, always written out: colours are user-chosen and may collide.
	/** `path` stands in for the code where a sub-project is named in full ("MATH221/labs"). */
	let { project, name = false, path }: { project: Row<'projects'> | undefined; name?: boolean; path?: string } = $props();
</script>

{#if project}
	<span class="tag" title={project.name}>
		<i style="background: {projectColor(project.color)}"></i><span class="code">{path ?? project.code}</span>{#if name}<span class="name">{project.name}</span>{/if}
	</span>
{/if}

<style>
	.tag {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		/* too little room: the name gives way first, and nothing paints over what is next to it */
		overflow: clip;
		color: var(--muted);
		font-size: 12.5px;
		font-weight: 500;
		white-space: nowrap;
	}
	/* the code shortens last, with an ellipsis, once the name has given way */
	.code {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	i {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 2.5px;
	}
	.name {
		flex-shrink: 100;
		min-width: 0;
		margin-left: 4px;
		color: var(--faint);
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>

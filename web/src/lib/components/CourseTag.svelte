<script lang="ts">
	import type { Row } from '#lib/supabase.js';
	import { courseColor } from '#lib/color.js';

	// Colour dot plus the course code, always written out: colours are user-chosen and may collide.
	let { course, name = false }: { course: Row<'courses'> | undefined; name?: boolean } = $props();
</script>

{#if course}
	<span class="tag" title={course.name}>
		<i style="background: {courseColor(course.color)}"></i>{course.code}{#if name}<span class="name">{course.name}</span>{/if}
	</span>
{/if}

<style>
	.tag {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		color: var(--muted);
		font-size: 12.5px;
		font-weight: 500;
		white-space: nowrap;
	}
	i {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 2.5px;
	}
	.name {
		margin-left: 4px;
		color: var(--faint);
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>

<script lang="ts">
	import { data } from '#lib/state/data.svelte.js';

	const titles = $derived(new Map(data.items.map((i) => [i.id, i.title])));
</script>

<main class="mx-auto max-w-xl p-6">
	<h1 class="text-2xl font-semibold">Study planner</h1>

	{#if data.error}
		<p class="mt-2 text-red-700" role="alert">Couldn't save: {data.error}</p>
	{/if}

	{#each data.plan.overloaded as o (o.item_id)}
		<p class="mt-2 text-amber-700">
			{titles.get(o.item_id)}: {o.minutes} min won't fit before it's due.
		</p>
	{/each}

	{#if !data.items.length}
		<p class="mt-4 text-gray-600">Nothing to plan yet.</p>
	{/if}

	{#each data.plan.days.filter((d) => d.chunks.length) as d (d.date)}
		<section class="mt-4">
			<h2 class="font-medium">{d.date} <span class="text-gray-500">{d.used}/{d.capacity} min</span></h2>
			<ul>
				{#each d.chunks as c (c.item_id + c.pinned)}
					<li class="flex gap-2 text-sm">
						{titles.get(c.item_id)}: {c.minutes} min
						<button class="underline" onclick={() => data.logWork(c.item_id, c.minutes)}>done</button>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</main>

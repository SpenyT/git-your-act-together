<script lang="ts">
	import { plan } from '#lib/engine/index.js';

	// Smoke test: the WASM scheduler running in the browser.
	const result = plan({
		today: new Date().toLocaleDateString('en-CA'),
		weekly: [60, 120, 120, 120, 120, 120, 60],
		items: [
			{
				id: 'midterm',
				due: new Date(Date.now() + 7 * 864e5).toLocaleDateString('en-CA'),
				remaining: 480,
				difficulty: 4,
				kind: 'exam'
			}
		]
	});
</script>

<main class="mx-auto max-w-xl p-6">
	<h1 class="text-2xl font-semibold">Study planner</h1>
	<p class="mt-2 text-sm text-gray-600">Engine online. Sample plan:</p>
	<ul class="mt-4 space-y-1 font-mono text-sm">
		{#each result.days.filter((d) => d.used) as d (d.date)}
			<li>{d.date}: {d.used}/{d.capacity} min</li>
		{/each}
	</ul>
</main>

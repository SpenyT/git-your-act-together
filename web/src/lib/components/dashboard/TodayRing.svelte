<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { capacityOn } from '#lib/state/plan-input.js';
	import { fmtMinutes } from '#lib/date.js';

	// Like an activity ring: what was done today against everything today holds (done + still planned).
	const today = $derived(data.today);
	const planned = $derived(data.plan.days[0]?.date === today ? data.plan.days[0].used : 0);
	const done = $derived(data.logs.filter((l) => l.date === today).reduce((s, l) => s + l.minutes, 0));
	const total = $derived(done + planned);
	const pct = $derived(total ? Math.min(1, done / total) : 0);
	const off = $derived(!total && !capacityOn(data, today));
	const R = 42;
	const C = 2 * Math.PI * R;
</script>

<section class="card" aria-labelledby="ring-h">
	<div class="card-h">
		<h2 id="ring-h">{m.ring_title()}</h2>
	</div>
	<div class="mid">
		<svg viewBox="0 0 100 100" role="meter" aria-label={m.ring_label({ done: fmtMinutes(done), total: fmtMinutes(total) })} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
			<circle class="track" cx="50" cy="50" r={R} />
			<circle class="fill" class:full={total && pct >= 1} opacity={pct ? 1 : 0} cx="50" cy="50" r={R} stroke-dasharray={C} stroke-dashoffset={C * (1 - pct)} />
		</svg>
		<p class="in num">
			{#if off}
				<span>{m.today_day_off()}</span>
			{:else}
				<b>{Math.round(pct * 100)}%</b>
				<span>{fmtMinutes(done)} / {fmtMinutes(total)}</span>
			{/if}
		</p>
	</div>
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
		aspect-ratio: 1; /* a square where its height is free (a phone); its tile decides elsewhere */
	}
	.mid {
		position: relative;
		flex: 1;
		min-height: 0;
		display: grid;
		place-items: center;
	}
	svg {
		grid-area: 1 / 1;
		width: 100%;
		height: 100%;
		max-width: 180px;
		max-height: 180px;
		min-height: 60px;
		transform: rotate(-90deg);
		pointer-events: none; /* rotated, its box can reach over the buttons below */
	}
	circle {
		fill: none;
		stroke-width: 10;
	}
	.track {
		stroke: var(--raised);
	}
	.fill {
		stroke: var(--accent-fill);
		stroke-linecap: round;
		transition: stroke-dashoffset 0.8s var(--ease-out-expo);
	}
	.fill.full {
		stroke: var(--ok);
	}
	.in {
		grid-area: 1 / 1;
		margin: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}
	.in b {
		font-size: 24px;
		font-weight: 650;
		line-height: 1.1;
	}
	.in span {
		font-size: 12px;
		color: var(--muted);
	}
	@media (prefers-reduced-motion: reduce) {
		.fill {
			transition: none;
		}
	}
</style>

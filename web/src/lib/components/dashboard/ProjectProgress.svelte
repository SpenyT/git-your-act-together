<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { projectProgress } from '#lib/metrics.js';
	import { projectColor } from '#lib/color.js';
	import { fmtMinutes } from '#lib/date.js';
	import ProjectTag from '../ProjectTag.svelte';
	import Num from '../Num.svelte';
	import Fold from './Fold.svelte';

	const rows = $derived(
		projectProgress(data.liveProjects, data.facts.projects).filter((r) => r.estimated && filters.visible(r.project.id))
	);
	const overall = $derived.by(() => {
		const est = rows.reduce((s, r) => s + r.estimated, 0);
		return est ? Math.round((rows.reduce((s, r) => s + r.done, 0) / est) * 100) : 0;
	});
</script>

<section class="card" aria-labelledby="projects-h">
	<div class="card-h">
		<h2 id="projects-h">{m.projects_title()}</h2>
		<span class="meta"><Num value={overall} />{m.projects_overall()}</span>
	</div>
	{#if rows.length}
		<Fold>
		<ul class:intro={ui.intro}>
			{#each rows as r, i (r.project.id)}
				<li style="--i: {i}">
					<div class="top">
						<ProjectTag project={r.project} name />
						<span class="v num">{fmtMinutes(r.done)} / {fmtMinutes(r.estimated)}</span>
					</div>
					<div class="track" role="progressbar" aria-label="{r.project.code}" aria-valuenow={r.pct} aria-valuemin={0} aria-valuemax={100}>
						<i style="width: {r.pct}%; background: {projectColor(r.project.color)}"></i>
					</div>
					<p class="sub num">{m.projects_open({ pct: r.pct, count: r.open })}</p>
				</li>
			{/each}
		</ul>
		</Fold>
	{:else}
		<p class="none">{m.projects_none()}</p>
	{/if}
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.top {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		align-items: center;
		min-width: 0;
	}
	.top :global(.tag) {
		color: var(--text);
		font-size: 13.5px;
	}
	.v {
		font-size: 12.5px;
		color: var(--muted);
		white-space: nowrap;
	}
	.track {
		margin-top: 7px;
		height: 6px;
		border-radius: 3px;
		background: var(--raised);
		overflow: hidden;
	}
	.track i {
		display: block;
		height: 100%;
		border-radius: 3px;
		transform-origin: left;
		transition: width 0.6s var(--ease-out-expo);
	}
	.intro .track i {
		animation: fill 0.9s var(--ease-out-expo) both;
		animation-delay: calc(var(--i) * 60ms + 100ms);
	}
	@keyframes fill {
		from {
			transform: scaleX(0);
		}
	}
	.sub {
		margin: 5px 0 0;
		font-size: 12px;
		color: var(--faint);
	}
	.none {
		margin: 0;
		color: var(--muted);
	}
</style>

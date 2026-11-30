<script lang="ts">
	import { getLocale } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { parseDay } from '#lib/date.js';
	import FilterChips from '#lib/components/FilterChips.svelte';
	import CommitBar from '#lib/components/CommitBar.svelte';
	import CommitLog from '#lib/components/CommitLog.svelte';
	import AlertBar from '#lib/components/dashboard/AlertBar.svelte';
	import TodayCard from '#lib/components/dashboard/TodayCard.svelte';
	import WeekHours from '#lib/components/dashboard/WeekHours.svelte';
	import OnTrack from '#lib/components/dashboard/OnTrack.svelte';
	import CourseProgress from '#lib/components/dashboard/CourseProgress.svelte';
	import WorkloadAhead from '#lib/components/dashboard/WorkloadAhead.svelte';

	const date = $derived(parseDay(data.today).toLocaleDateString(getLocale(), { weekday: 'long', month: 'long', day: 'numeric' }));
</script>

<svelte:head><title>{m.dash_title()}</title></svelte:head>

<div class="page">
	<header class="ph">
		<div>
			<h1>{m.nav_today()}</h1>
			<p class="date">{date}</p>
		</div>
		<FilterChips />
	</header>

	<!-- Two independent columns on desktop, so a card growing (the commit line's lint messages, its
	     formats list, the log opening) only moves what is under it in its own column. On phones the
	     columns dissolve and `order` sets the reading order. -->
	<div class="grid">
		<div class="alertslot"><AlertBar /></div>
		<div class="col">
			<div class="k"><CommitBar /></div>
			<div class="a"><TodayCard /></div>
			<div class="c"><OnTrack /></div>
		</div>
		<div class="col">
			<div class="l"><CommitLog /></div>
			<div class="b"><WeekHours /></div>
			<div class="d"><CourseProgress /></div>
			<div class="e"><WorkloadAhead /></div>
		</div>
	</div>
</div>

<style>
	.page {
		max-width: 1280px;
		margin: 0 auto;
		padding: 20px 16px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.ph {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px 24px;
	}
	h1 {
		margin: 0;
		font-size: 24px;
		font-weight: 600;
		letter-spacing: -0.025em;
		line-height: 1.15;
	}
	.date {
		margin: 2px 0 0;
		color: var(--muted);
	}
	.grid {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.col {
		display: contents;
	}
	.col > div {
		min-width: 0;
	}
	.k {
		order: 1;
	}
	.l {
		order: 2;
	}
	.alertslot {
		display: contents;
	}
	.alertslot > :global(*) {
		order: 3;
	}
	.a {
		order: 4;
	}
	.b {
		order: 5;
	}
	.c {
		order: 6;
	}
	.d {
		order: 7;
	}
	.e {
		order: 8;
	}
	@media (min-width: 900px) {
		.page {
			padding: 28px 32px;
			gap: 20px;
		}
		.grid {
			display: grid;
			grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
			gap: 20px;
			align-items: start;
		}
		.col {
			display: flex;
			flex-direction: column;
			gap: 20px;
			min-width: 0;
		}
		.alertslot > :global(*) {
			grid-column: 1 / -1;
			order: 0;
		}
	}
</style>

<script lang="ts">
	import type { Component } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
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
	import YearGrid from '#lib/components/dashboard/YearGrid.svelte';
	import { COLUMNS, GAP, ROW, resolveLayout, visible, type CardId, type Device } from '#lib/components/dashboard/cards.js';

	const CARD: Record<CardId, Component> = {
		commit: CommitBar,
		log: CommitLog,
		today: TodayCard,
		week: WeekHours,
		track: OnTrack,
		courses: CourseProgress,
		load: WorkloadAhead,
		year: YearGrid
	};

	const date = $derived(parseDay(data.today).toLocaleDateString(getLocale(), { weekday: 'long', month: 'long', day: 'numeric' }));

	// A phone and a computer keep their own arrangement. The 900px line is the one the whole app uses.
	const wide = new MediaQuery('(min-width: 900px)');
	const device = $derived<Device>(wide.current ? 'desktop' : 'phone');
	const tiles = $derived(visible(resolveLayout(data.layouts[device], device)));
</script>

<svelte:head><title>{m.dash_title()}</title></svelte:head>

<div class="app-page">
	<header class="page-head">
		<div>
			<h1>{m.nav_today()}</h1>
			<p class="date">{date}</p>
		</div>
		<FilterChips />
	</header>

	<div class="page">
		<AlertBar />
		<!-- Tiles: a width in columns and a height in rows each; the browser packs them. Only the cards
		     that are on the page are mounted, so a removed card costs nothing. -->
		<div class="tiles" style="--cols: {COLUMNS[device]}; --row: {ROW}px; --gap: {GAP}px">
			{#each tiles as t (t.id)}
				{@const Card = CARD[t.id]}
				<div class="tile" data-card={t.id} style="grid-column: span {t.w}; grid-row: span {t.h}">
					<Card />
				</div>
			{/each}
		</div>
	</div>
</div>

<style>
	.date {
		margin: 2px 0 0;
		color: var(--muted);
	}
	.page {
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		grid-auto-rows: var(--row);
		grid-auto-flow: row dense;
		gap: var(--gap);
	}
	.tile {
		min-width: 0;
		min-height: 0;
	}
	/* The card fills its tile and scrolls inside it when it has more than fits. */
	.tile > :global(*) {
		height: 100%;
		box-sizing: border-box;
		overflow: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
	}
	/* The commit line opens suggestions and messages below itself: over the tiles, not clipped. */
	.tile[data-card='commit'] > :global(*) {
		overflow: visible;
	}
	.tile:focus-within {
		position: relative;
		z-index: 3;
	}
</style>

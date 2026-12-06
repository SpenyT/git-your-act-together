<script lang="ts">
	import { onDestroy, tick, type Component } from 'svelte';
		import { prefersReducedMotion } from 'svelte/motion';
	import { MediaQuery } from 'svelte/reactivity';
	import { getLocale } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { act, ui } from '#lib/state/ui.svelte.js';
	import { glideTiles, smoothHeight } from '#lib/animate.js';
	import { record } from '#lib/state/history.js';
	import Icon from '#lib/components/Icon.svelte';
	import { parseDay } from '#lib/date.js';
	import FilterChips from '#lib/components/FilterChips.svelte';
	import CommitBar from '#lib/components/CommitBar.svelte';
	import CommitLog from '#lib/components/CommitLog.svelte';
	import AlertBar from '#lib/components/dashboard/AlertBar.svelte';
	import TodayCard from '#lib/components/dashboard/TodayCard.svelte';
	import WeekHours from '#lib/components/dashboard/WeekHours.svelte';
	import OnTrack from '#lib/components/dashboard/OnTrack.svelte';
	import ProjectProgress from '#lib/components/dashboard/ProjectProgress.svelte';
	import WorkloadAhead from '#lib/components/dashboard/WorkloadAhead.svelte';
	import YearGrid from '#lib/components/dashboard/YearGrid.svelte';
	import UpNext from '#lib/components/dashboard/UpNext.svelte';
	import NextDeadline from '#lib/components/dashboard/NextDeadline.svelte';
	import Streak from '#lib/components/dashboard/Streak.svelte';
	import TodayRing from '#lib/components/dashboard/TodayRing.svelte';
	import TimerCard from '#lib/components/dashboard/TimerCard.svelte';
	import { COLUMNS, GAP, ROW, UNIT, reset, resolveLayout, restore, rowSpan, visible, type CardId, type Device, type Slot } from '#lib/components/dashboard/cards.js';
	import type LayoutBarT from '#lib/components/dashboard/LayoutBar.svelte';
	import type TileChromeT from '#lib/components/dashboard/TileChrome.svelte';

	const CARD: Record<CardId, Component> = {
		commit: CommitBar,
		next: UpNext,
		ring: TodayRing,
		streak: Streak,
		timer: TimerCard,
		due: NextDeadline,
		log: CommitLog,
		today: TodayCard,
		week: WeekHours,
		track: OnTrack,
		projects: ProjectProgress,
		load: WorkloadAhead,
		year: YearGrid
	};

	const NAME: Record<CardId, () => string> = {
		commit: m.card_commit,
		next: m.next_title,
		ring: m.ring_title,
		streak: m.streak_title,
		timer: m.timer_card_title,
		due: m.due_title,
		log: m.commit_log,
		today: m.today_title,
		week: m.week_title,
		track: m.track_title,
		projects: m.projects_title,
		load: m.load_title,
		year: m.year_title
	};

	const date = $derived(parseDay(data.today).toLocaleDateString(getLocale(), { weekday: 'long', month: 'long', day: 'numeric' }));

	// A phone and a computer keep their own arrangement. The 12-column grid needs ~900px of content to give
	// its 3-column cards room (viewport minus the 240px sidebar and the page padding), so below 1200px
	// (a half-width window) the cards stack in the 2-column layout instead of being squeezed.
	const wide = new MediaQuery('(min-width: 1200px)');
	const device = $derived<Device>(wide.current ? 'desktop' : 'phone');
	const saved = $derived(resolveLayout(data.layouts[device], device));
	/** The arrangement being changed right now (a drag in progress); null when it is just what is saved. */
	let draft = $state<Slot[] | null>(null);
	const list = $derived(draft ?? saved);
	const tiles = $derived(visible(list));
	const off = $derived(list.filter((s) => s.off).map((s) => ({ id: s.id, name: NAME[s.id]() })));
	let lifted = $state<string | null>(null);

	// Editing: the tools are a separate chunk, fetched when the button is hovered or pressed.
	const editing = $derived(ui.layoutEdit);
	let Bar = $state<typeof LayoutBarT>();
	let Chrome = $state<typeof TileChromeT>();
	let warming: Promise<void> | undefined;
	function warm() {
		warming ??= Promise.all([import('#lib/components/dashboard/LayoutBar.svelte'), import('#lib/components/dashboard/TileChrome.svelte')]).then(([b, c]) => {
			Bar = b.default;
			Chrome = c.default;
		});
	}
	$effect(() => {
		if (editing) warm();
	});
	onDestroy(() => (ui.layoutEdit = false));

	// Tiles that end up somewhere else after any change of layout slide there (see glideTiles). Growing from
	// the commit line takes as long as the card's own edge, so the two move together and never overlap.
	let gridEl = $state<HTMLElement>();
	const folds = (el: HTMLElement) => {
		el.addEventListener('fold', onfold);
		return () => el.removeEventListener('fold', onfold);
	};
	$effect(() => {
		void list;
		void grown;
		void device;
		if (!gridEl) return;
		const ms = commitDriven ? 360 : 260;
		commitDriven = false;
		glideTiles(gridEl, gridEl.querySelector('.tile.lift'), ms);
	});

	// The commit line opens its format guide and its notes in place, and a list card can be opened to all of
	// its rows ("View more", see Fold). Those grow their tile (rows, from what they measure) instead of
	// scrolling, and the tiles under them glide down.
	let grown = $state<Record<string, number>>({}); // card -> its height in grid rows (UNIT tall)
	let opened = $state<Record<string, boolean>>({}); // list cards opened to all their rows
	let commitDriven = false; // the next layout change comes from a card growing
	function onfold(e: Event) {
		const id = (e.target as HTMLElement).closest<HTMLElement>('[data-card]')?.dataset.card;
		if (!id) return;
		commitDriven = true;
		opened[id] = (e as CustomEvent<boolean>).detail;
		if (!opened[id]) delete grown[id];
	}
	/** `key` is the card's id, plus "+" when it is open: a closed list card is just its tile. */
	function grows(node: HTMLElement, key: string) {
		let stop: (() => void) | undefined;
		const start = (k: string) => {
			const id = k.replace('+', '');
			const card = node.firstElementChild;
			if (card && (id === 'commit' || k.endsWith('+'))) stop = watch(card as HTMLElement, id);
		};
		start(key);
		return {
			update(k: string) {
				stop?.();
				stop = undefined;
				start(k);
			},
			destroy: () => stop?.()
		};
	}
	function watch(card: HTMLElement, id: string) {
		// The card's own edge glides (smoothHeight); the tile takes the rows for the height it is heading
		// for at once, so the tiles under it glide down alongside. Applied on the next frame: changing the
		// grid inside an observer callback makes the browser log "ResizeObserver loop completed...".
		// The tile is whole rows, so the card is topped up to fill them (--fill): the leftover (under one row,
		// UNIT px) would otherwise show as extra space above the tile below.
		let frame = 0;
		let fill = 0;
		const sm = smoothHeight(card, {
			onsize: (height) => {
				cancelAnimationFrame(frame);
				frame = requestAnimationFrame(() => {
					const natural = height - fill; // what the card needs without the top-up
					const rows = Math.ceil((natural + GAP) / UNIT); // the tile has a GAP margin under it
					const next = Math.max(0, rows * UNIT - GAP - natural);
					if (rows !== grown[id]) commitDriven = true;
					grown[id] = rows;
					if (Math.abs(next - fill) >= 1) {
						fill = next;
						card.style.setProperty('--fill', `${next}px`);
					}
				});
			}
		});
		return () => {
			cancelAnimationFrame(frame);
			sm.destroy();
		};
	}


	const set = (next: Slot[]) => (draft = next);
	const lift = (id: string | null) => (lifted = id);
	/** A change is done: save it once, and make it something Ctrl+Z can take back. */
	function commit(before: Slot[], label: string, loud = false) {
		const after = list;
		draft = null;
		if (JSON.stringify(before) === JSON.stringify(after)) return;
		const dev = device;
		void data.setLayout(dev, after);
		const step = { undo: () => data.setLayout(dev, before), redo: () => data.setLayout(dev, after) };
		if (loud) act(label, step);
		else record({ label, ...step });
	}
	async function add(id: string) {
		const before = list;
		set(restore(list, id as CardId, device));
		commit(before, m.layout_added({ card: NAME[id as CardId]() }), true);
		await tick();
		document.querySelector(`[data-card="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion.current ? 'auto' : 'smooth' });
	}
	function startOver() {
		const before = list;
		set(reset(device));
		commit(before, m.layout_reset_done(), true);
	}
	function onkey(e: KeyboardEvent) {
		if (editing && e.key === 'Escape' && !e.defaultPrevented) ui.layoutEdit = false;
	}
</script>

<svelte:head><title>{m.dash_title()}</title></svelte:head>
<svelte:window onkeydown={onkey} />

<div class="app-page">
	<header class="page-head">
		<div>
			<h1>{m.nav_today()}</h1>
			<p class="date">{date}</p>
		</div>
		<div class="tools">
			<FilterChips />
			{#if !editing}
				<button class="btn btn-ghost" onpointerenter={warm} onfocus={warm} onclick={() => (ui.layoutEdit = true)}><Icon name="settings" size={15} />{m.layout_edit()}</button>
			{/if}
		</div>
	</header>

	<div class="page">
		{#if editing && Bar}<Bar {off} onadd={add} onreset={startOver} ondone={() => (ui.layoutEdit = false)} />{/if}
		<AlertBar />
		{#if !editing && !tiles.length}
			<!-- Every card was taken off. Say so, and give the way back. -->
			<div class="bare">
				<p>{m.layout_empty()}</p>
				<button class="again" onclick={startOver}>{m.layout_empty_back()}</button>
			</div>
		{/if}
		<!-- Tiles: a width in columns and a height in rows each; the browser packs them. Only the cards
		     that are on the page are mounted, so a removed card costs nothing. -->
		<div class="tiles" class:fit={device === 'phone'} bind:this={gridEl} {@attach folds} style="--cols: {COLUMNS[device]}; --row: {ROW}px; --gap: {GAP}px; --unit: {UNIT}px">
			{#each tiles as t (t.id)}
				{@const Card = CARD[t.id]}
				<div
					class="tile"
					class:lift={lifted === t.id}
					class:open={opened[t.id]}
					data-card={t.id}
					style:grid-column="span {t.w}"
					style:grid-row="span {Math.max(rowSpan(t.h), t.id === 'commit' || opened[t.id] ? (grown[t.id] ?? 0) : 0)}"
					style:--h={t.h}
				>
					<div class="body" inert={editing} use:grows={t.id + (opened[t.id] ? '+' : '')}><Card /></div>
					{#if editing && Chrome}<Chrome cell={t} {list} {device} name={NAME[t.id]()} {set} {commit} {lift} />{/if}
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
	.bare {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		padding: 18vh 0 8vh;
		color: var(--muted);
		text-align: center;
	}
	.bare p {
		margin: 0;
	}
	/* A link, not a button: the way back is a joke, not a call to action. */
	.again {
		padding: 0;
		border: 0;
		background: none;
		color: var(--text);
		font: inherit;
		text-decoration: underline dotted;
		text-underline-offset: 4px;
		cursor: pointer;
	}
	.again:hover {
		color: var(--accent, var(--text));
	}
	.tiles {
		position: relative; /* the tiles measure themselves against it while one is dragged */
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		grid-auto-rows: var(--unit);
		grid-auto-flow: row dense;
		column-gap: var(--gap);
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
		justify-content: flex-end;
	}
	.tools > .btn {
		margin-left: auto; /* flush right even when the filter chips fill the row */
	}
	.tile {
		margin-bottom: var(--gap); /* the gap under it: the rows are finer than the gap, so it is not a row-gap */
		position: relative;
		min-width: 0;
		min-height: 0;
		border-radius: 12px;
	}
	.tile.lift {
		z-index: 30;
		box-shadow: 0 22px 48px -14px rgb(0 0 0 / 0.4);
		will-change: transform;
	}
	.body {
		height: 100%;
		min-width: 0;
		container-type: inline-size; /* cards adapt to their tile's width (@container), not the window's */
	}
	/* where the tile's height is fixed, to its height too: a short tile makes a card compact. Not the commit
	   line, an opened list or a phone, whose tile is as tall as the card. */
	.tiles:not(.fit) .tile:not(.open, [data-card='commit']) .body {
		container-type: size;
	}
	/* The card fills its tile and never scrolls: a list with more than fits folds behind "View more" (Fold). */
	.body > :global(*) {
		height: 100%;
		/* a card that keeps a square (aspect-ratio) takes its width from its tile, not from the tile's height */
		width: 100%;
		box-sizing: border-box;
		overflow: hidden;
	}
	/* The commit line opens suggestions and messages below itself: over the tiles, not clipped. */
	/* It is as tall as it needs (never less than its tile) and the tile follows it: see grows(). */
	.tile[data-card='commit'] .body > :global(*),
	.tile.open .body > :global(*) {
		height: auto;
		min-height: calc(var(--h) * var(--row) + (var(--h) - 1) * var(--gap));
		overflow: visible;
	}
	/* On a phone the cards are one stack, so a fixed height only leaves empty space under short content:
	   each card is as tall as what it shows, and its height is a ceiling past which it scrolls. */
	.tiles.fit {
		grid-auto-rows: auto;
	}
	.tiles.fit .tile {
		grid-row: auto !important;
	}
	.tiles.fit .body > :global(*) {
		height: auto;
		max-height: calc(var(--h) * var(--row) + (var(--h) - 1) * var(--gap));
	}
	/* the year map sizes its squares from the room it is given, so it keeps its set height */
	.tiles.fit .tile[data-card='year'] .body > :global(*) {
		height: calc(var(--h) * var(--row) + (var(--h) - 1) * var(--gap));
	}
	.tiles.fit .tile[data-card='commit'] .body > :global(*),
	.tiles.fit .tile.open .body > :global(*) {
		min-height: 0;
		max-height: none;
	}
	.tile:focus-within {
		position: relative;
		z-index: 3;
	}
</style>

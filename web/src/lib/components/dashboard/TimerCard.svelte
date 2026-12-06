<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { breakNow, clock, elapsed, isIdle, pause, phaseMs, remaining, skipBreak, start } from '#lib/timer.js';
	import Icon from '../Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';

	// The study timer, small: the same state as the Git On It page (the layout ticks it and rings it).
	const s = $derived(data.study);
	const now = $derived(s.started_at ? ui.now : Date.now());
	const focus = $derived(s.phase === 'focus');
	const open = $derived(phaseMs(s) === Infinity);
	const spent = $derived(elapsed(s, now));
	const shown = $derived(s.count_up || open ? spent : remaining(s, now));
	const frac = $derived(open ? (spent % 3_600_000) / 3_600_000 : Math.min(1, spent / phaseMs(s)));
	const idle = $derived(isIdle(s));

	// What a start works on: the one picked on the timer page, else the first thing planned today.
	const todays = $derived(data.plan.days[0]?.date === data.today ? data.plan.days[0].chunks : []);
	const itemId = $derived(s.item_id && data.itemById.has(s.item_id) ? s.item_id : (todays[0]?.item_id ?? ''));
	const item = $derived(data.itemById.get(itemId));

	const status = $derived(
		!focus ? (s.phase === 'long' ? m.timer_status_long_break() : m.timer_status_break()) : idle ? m.timer_status_ready() : s.started_at ? m.timer_status_focus() : m.timer_status_paused()
	);
	const act = (f: typeof start) => data.setStudy(f(s, Date.now()));
	const begin = () => itemId && data.setStudy({ patch: { ...start(s, Date.now()).patch, item_id: itemId } });
</script>

<section class="card" class:brk={!focus} aria-labelledby="timer-card-h">
	<div class="card-h">
		<h2 id="timer-card-h"><a href="/study">{m.timer_card_title()}</a></h2>
		<Tooltip text={m.nav_timer()}><a class="btn btn-ghost icon-btn" href="/study" aria-label={m.nav_timer()}><Icon name="external" size={16} /></a></Tooltip>
	</div>
	<div class="mid" style="--frac: {frac}">
		<svg viewBox="0 0 100 100" aria-hidden="true">
			<circle class="track" cx="50" cy="50" r="44" />
			<circle class="arc" cx="50" cy="50" r="44" pathLength="1" />
		</svg>
		<p class="time num" role="timer" aria-label={(s.count_up || open ? m.timer_clock_spent : m.timer_clock_left)({ status, clock: clock(shown) })}>{clock(shown)}</p>
	</div>
	<p class="what">{item?.title ?? m.timer_nothing()}</p>
	<div class="acts">
		{#if idle}
			<button class="btn btn-primary" disabled={!itemId} onclick={begin}><Icon name="play" size={15} />{m.timer_start()}</button>
		{:else}
			{#if s.started_at}
				<Tooltip text={m.timer_pause()}><button class="btn btn-primary icon-btn" aria-label={m.timer_pause()} onclick={() => act(pause)}><Icon name="pause" size={15} /></button></Tooltip>
			{:else}
				<Tooltip text={m.timer_resume()}><button class="btn btn-primary icon-btn" aria-label={m.timer_resume()} onclick={() => act(start)}><Icon name="play" size={15} /></button></Tooltip>
			{/if}
			{#if focus}
				<button class="btn" onclick={() => act(breakNow)}>{m.timer_break_now()}</button>
			{:else}
				<button class="btn" onclick={() => act(skipBreak)}>{m.timer_skip_break()}</button>
			{/if}
		{/if}
	</div>
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
		aspect-ratio: 1; /* a square where its height is free (a phone); its tile decides elsewhere */
		container-type: inline-size;
	}
	h2 a {
		color: inherit;
		text-decoration: none;
	}
	h2 a:hover {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.mid {
		position: relative;
		flex: 1;
		min-height: 70px;
		display: grid;
		place-items: center;
	}
	svg {
		grid-area: 1 / 1;
		width: 100%;
		height: 100%;
		max-width: 170px;
		max-height: 170px;
		transform: rotate(-90deg);
		pointer-events: none; /* rotated, its box can reach over the buttons below */
	}
	circle {
		fill: none;
		stroke-width: 7;
	}
	.track {
		stroke: var(--raised);
	}
	.arc {
		stroke: var(--accent-fill);
		stroke-linecap: round;
		stroke-dasharray: 1;
		stroke-dashoffset: calc(1 - var(--frac));
		transition: stroke-dashoffset 1s linear;
	}
	.brk .arc {
		stroke: var(--ok);
	}
	.time {
		grid-area: 1 / 1;
		margin: 0;
		font-size: 24px;
		font-weight: 650;
		letter-spacing: -0.01em;
	}
	.what {
		margin: 6px 0 0;
		font-size: 12.5px;
		color: var(--muted);
		text-align: center;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.acts {
		display: flex;
		justify-content: center;
		gap: 8px;
		margin-top: 6px;
	}
	/* half a phone: the clock and the one button that matters */
	@container (max-width: 180px) {
		.what,
		.acts .btn:not(.btn-primary) {
			display: none;
		}
		.time {
			font-size: 20px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.arc {
			transition: none;
		}
	}
</style>

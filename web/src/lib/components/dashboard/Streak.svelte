<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/i18n.js';
	import { data } from '#lib/state/data.svelte.js';
	import { yearActivity } from '#lib/metrics.js';
	import { addDays, fmtMinutes, parseDay } from '#lib/date.js';
	import Tooltip from '#lib/components/Tooltip.svelte';

	const today = $derived(data.today);
	const streak = $derived(yearActivity(data.logs, Number(today.slice(0, 4)), today).streak);
	const perDay = $derived.by(() => {
		const map = new Map<string, number>();
		for (const l of data.logs) map.set(l.date, (map.get(l.date) ?? 0) + l.minutes);
		return map;
	});
	const week = $derived(Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((date) => ({ date, minutes: perDay.get(date) ?? 0 })));
	const doneToday = $derived((perDay.get(today) ?? 0) > 0);

	// The flame burns hotter as the streak grows: yellow, orange, red, magenta, then blue, the hottest.
	// ponytail: fixed day thresholds; tune them here.
	const heat = $derived(streak >= 30 ? 'blue' : streak >= 14 ? 'magenta' : streak >= 7 ? 'red' : streak >= 3 ? 'orange' : streak >= 1 ? 'yellow' : 'cold');
</script>

<section class="card" aria-labelledby="streak-h">
	<div class="card-h">
		<h2 id="streak-h">{m.streak_title()}</h2>
	</div>
	<div class="mid">
		<svg class="flame {heat}" viewBox="0 0 24 24" aria-hidden="true">
			<path d="M12 2c.6 3.2-1.2 5-2.8 6.8C7.6 10.6 6 12.4 6 15a6 6 0 0 0 12 0c0-2.3-1-4.1-2.2-5.4.1 1.6-.5 2.8-1.6 3.3.4-3.6-.6-7.6-2.2-10.9Z" />
			<path class="core" d="M12 21a3 3 0 0 1-3-3c0-1.7 1.4-2.7 2.2-4 .3 1.2 1 1.8 1.8 2.3.6.4 1 1 1 1.7a3 3 0 0 1-2 3Z" />
		</svg>
		<p class="n num" aria-label="{streak} {m.streak_days({ count: streak })}"><b>{streak}</b><span>{m.streak_days({ count: streak })}</span></p>
		<p class="sub">{streak && !doneToday ? m.streak_keep() : !streak ? m.streak_none() : ''}</p>
	</div>
	<Tooltip cells="[data-tip]">
	<ol class="week" aria-label={m.streak_week()}>
		{#each week as d (d.date)}
			<li class:on={d.minutes > 0} class:today={d.date === today} data-tip="{parseDay(d.date).toLocaleDateString(getLocale(), { weekday: 'long' })}: {fmtMinutes(d.minutes)}">
				<i></i><span aria-hidden="true">{parseDay(d.date).toLocaleDateString(getLocale(), { weekday: 'narrow' })}</span><span class="sr-only">{parseDay(d.date).toLocaleDateString(getLocale(), { weekday: 'long' })}: {fmtMinutes(d.minutes)}</span>
			</li>
		{/each}
	</ol>
	</Tooltip>
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
		aspect-ratio: 1; /* a square where its height is free (a phone); its tile decides elsewhere */
		container-type: inline-size;
	}
	/* half a phone: the number and the dots, nothing else */
	@container (max-width: 180px) {
		.sub,
		.n span,
		.week span {
			display: none;
		}
		.flame {
			width: 30px;
			height: 30px;
		}
		.n {
			flex-direction: column;
			align-items: center;
			gap: 0;
		}
		.n b {
			font-size: 26px;
		}
		.week i {
			width: 8px;
			height: 8px;
			margin-bottom: 0;
		}
	}
	.mid {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: 0;
		text-align: center;
	}
	.flame {
		/* grows with the card: 44px when small, up to 96px when the tile is wide */
		width: clamp(44px, 24cqw, 96px);
		height: clamp(44px, 24cqw, 96px);
		flex: none;
		transition: color 0.4s ease-out;
		--fire: var(--faint);
		color: var(--fire);
	}
	.flame path {
		fill: currentColor;
	}
	.flame .core {
		fill: color-mix(in srgb, var(--fire) 35%, white);
	}
	.flame.cold .core {
		fill: none;
	}
	.yellow {
		--fire: #f2b705;
	}
	.orange {
		--fire: #ff7a1a;
	}
	.red {
		--fire: #e8392c;
	}
	.magenta {
		--fire: #d6338f;
	}
	.blue {
		--fire: #3d7bff;
	}
	.n {
		margin: 4px 0 0;
		display: flex;
		align-items: baseline;
		gap: 6px;
	}
	.n b {
		font-size: 30px;
		font-weight: 650;
		line-height: 1.1;
	}
	.n span,
	.sub {
		color: var(--muted);
		font-size: 12.5px;
	}
	.sub {
		margin: 2px 0 0;
		min-height: 1.3em;
	}
	.week {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		gap: 4px;
		text-align: center;
	}
	.week i {
		display: block;
		width: 10px;
		height: 10px;
		margin: 0 auto 3px;
		border-radius: 50%;
		background: var(--raised);
		border: 1px solid var(--line-strong);
	}
	.week .on i {
		background: var(--accent-fill);
		border-color: var(--accent-fill);
	}
	.week span {
		font-size: 10.5px;
		color: var(--faint);
	}
	.week .today span {
		color: var(--text);
		font-weight: 600;
	}
</style>

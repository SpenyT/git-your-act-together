<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { data } from '#lib/state/data.svelte.js';
	import { filters } from '#lib/state/filters.svelte.js';
	import { yearActivity } from '#lib/metrics.js';
	import { dayMonth, fmtMinutes, monthName } from '#lib/date.js';
	import Icon from '../Icon.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';

	const thisYear = $derived(Number(data.today.slice(0, 4)));
	let picked = $state<number>();
	const year = $derived(picked ?? thisYear);

	const logs = $derived(data.logs.filter((l) => filters.visible(data.itemById.get(l.item_id)?.project_id)));
	const first = $derived(Math.min(thisYear, ...logs.map((l) => Number(l.date.slice(0, 4)))));
	const a = $derived(yearActivity(logs, year, data.today));
	// A month's name goes over the first week that holds its first days.
	const months = $derived(
		a.weeks.map((w, i) => {
			const c = w.find((x) => x);
			const seen = i && a.weeks[i - 1].find((x) => x)?.date.slice(0, 7) === c?.date.slice(0, 7);
			return c && !seen && Number(c.date.slice(8)) <= 7 ? monthName(c.date) : '';
		})
	);
</script>

<section class="card" aria-labelledby="year-h">
	<div class="card-h">
		<h2 id="year-h">{m.year_title()}</h2>
		<span class="nav">
			<button class="btn btn-ghost icon-btn" aria-label={m.year_prev()} disabled={year <= first} onclick={() => (picked = year - 1)}><Icon name="left" size={16} /></button>
			<span class="num yr">{year}</span>
			<button class="btn btn-ghost icon-btn" aria-label={m.year_next()} disabled={year >= thisYear} onclick={() => (picked = year + 1)}><Icon name="right" size={16} /></button>
		</span>
	</div>

	<div class="map" role="group" aria-label={m.year_grid({ year })}>
		<div class="months" style="--n: {a.weeks.length}" aria-hidden="true">
			{#each months as name, i (i)}<span>{name}</span>{/each}
		</div>
		<Tooltip cells="[data-tip]" cols={7}>
		<div class="weeks" style="--n: {a.weeks.length}">
			{#each a.weeks as week, i (i)}
				<div class="week">
					{#each week as c, j (j)}
						{#if c}
							<i class="lv{c.level}" class:future={c.date > data.today} data-tip={m.year_day({ day: dayMonth(c.date), time: fmtMinutes(c.minutes) })}></i>
						{:else}
							<i class="void"></i>
						{/if}
					{/each}
				</div>
			{/each}
		</div>
		</Tooltip>
	</div>

	<p class="foot num">
		<span class="stats">
			<span>{m.year_meta({ time: fmtMinutes(a.total), days: a.days })}</span>
			{#if year === thisYear && a.streak}<span aria-hidden="true">·</span><span>{m.year_streak({ count: a.streak })}</span>{/if}
		</span>
		<span class="scale" aria-hidden="true">{m.year_less()} <i class="lv0"></i><i class="lv1"></i><i class="lv2"></i><i class="lv3"></i><i class="lv4"></i> {m.year_more()}</span>
	</p>
</section>

<style>
	.nav {
		display: inline-flex;
		align-items: center;
		gap: 2px;
	}
	.nav .icon-btn {
		width: 28px;
		height: 28px;
	}
	.yr {
		min-width: 38px;
		text-align: center;
		font-size: 13px;
		color: var(--muted);
	}
	/* The card is as tall as its tile, so the map takes what is left and its squares are as big as fit
	   both ways: across (a year is ~53 weeks) and down (7 days). Nothing is cropped at any shape. */
	.card {
		display: flex;
		flex-direction: column;
	}
	.map {
		--gap: 2px;
		flex: 1 1 0;
		min-height: 0;
		container-type: size;
		/* when the squares are limited by width, the room left over is split above and below, not all under the map */
		display: grid;
		align-content: center;
	}
	.months,
	.weeks {
		--c: min(calc((100cqw - (var(--n, 53) - 1) * var(--gap)) / var(--n, 53)), calc((100cqh - 18px - 6 * var(--gap)) / 7));
		display: grid;
		grid-template-columns: repeat(var(--n, 53), var(--c));
		justify-content: center;
		gap: var(--gap);
	}
	.months {
		height: 14px;
		margin-bottom: 4px;
		font-size: 10.5px;
		line-height: 14px;
		color: var(--faint);
	}
	.months span {
		white-space: nowrap;
		overflow: visible;
	}
	.week {
		display: grid;
		grid-template-rows: repeat(7, var(--c));
		gap: var(--gap);
	}
	.week i,
	.scale i {
		display: block;
		border-radius: 2px;
		background: var(--raised);
	}
	.scale i {
		aspect-ratio: 1;
	}
	.week .void {
		background: none;
	}
	.future {
		opacity: 0.45;
	}
	i.lv1 {
		background: color-mix(in srgb, var(--accent-fill) 28%, var(--raised));
	}
	i.lv2 {
		background: color-mix(in srgb, var(--accent-fill) 52%, var(--raised));
	}
	i.lv3 {
		background: color-mix(in srgb, var(--accent-fill) 76%, var(--raised));
	}
	i.lv4 {
		background: var(--accent-fill);
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 6px 12px;
		margin: 12px 0 0;
		font-size: 12px;
		color: var(--muted);
	}
	.stats {
		display: inline-flex;
		gap: 0.5ch;
	}
	.scale {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}
	.scale i {
		width: 10px;
	}
</style>

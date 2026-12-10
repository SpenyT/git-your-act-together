<script lang="ts" module>
	export type SubNavItem = { href: string; label: string; current?: boolean; color?: string; count?: number; icon?: IconName; children?: SubNavItem[]; onclick?: (e: MouseEvent) => void };
</script>

<script lang="ts">
	import Icon, { type IconName } from './Icon.svelte';
	/**
	 * A branch of links under a nav entry, drawn like a git graph. The whole tree is one SVG behind the links:
	 * each link has one path (down its rail, round a curve, out to the link), so joins are clean at any zoom and
	 * the rail ends at the last link. Only the current link is lit: the rail down to it draws itself in, in the tint
	 * (grey by default). `color` sets the tint for all of it, an item's own `color` wins for its path. An item may hold `children`, which hang
	 * off its link one level in. The caller decides which link is current (scroll-spy, route, filter).
	 */
	let { items, label, color }: { items: SubNavItem[]; label?: string; color?: string } = $props();

	const H = 32; // a row
	const STEP = 16; // each level's indent: the rail to the line's end
	const R = 9; // the elbow's radius
	const X0 = 1.5; // the first rail's x, so its stroke is not cut at the edge
	const railX = (depth: number) => X0 + depth * STEP;
	const nodeX = (depth: number) => railX(depth) + STEP;

	type Row = { item: SubNavItem; depth: number; parent: number; prev: number };
	const rows = $derived.by(() => {
		const out: Row[] = [];
		const walk = (list: SubNavItem[], depth: number, parent: number) => {
			let prev = -1;
			for (const item of list) {
				const i = out.push({ item, depth, parent, prev }) - 1;
				prev = i;
				if (item.children?.length) walk(item.children, depth + 1, i);
			}
		};
		walk(items, 0, -1);
		return out;
	});
	const at = $derived(rows.findIndex((r) => r.item.current));
	const cy = (i: number) => i * H + H / 2;
	const width = $derived(Math.max(...rows.map((r) => nodeX(r.depth)), 0) + 8);

	/** Down the rail from where it left the row above, round the corner, and out to the link. */
	function path(r: Row, i: number) {
		const rx = railX(r.depth);
		const from = r.prev >= 0 ? cy(r.prev) - R : r.parent >= 0 ? cy(r.parent) : -3;
		return `M${rx} ${from}V${cy(i) - R}${elbow(r, i)}`;
	}
	/** The whole way from the top of the rail to this link: what lights up for the current one (the other links' arms stay quiet). */
	function lit(r: Row, i: number) {
		const rx = railX(r.depth);
		return `M${rx} ${r.parent >= 0 ? cy(r.parent) : -3}V${cy(i) - R}${elbow(r, i)}`;
	}
	const elbow = (r: Row, i: number) => `A${R} ${R} 0 0 0 ${railX(r.depth) + R} ${cy(i)}H${nodeX(r.depth)}`;

	// The link under the pointer (or the keyboard) previews the path to it, a shade quieter than the current one.
	let hover = $state(-1);

	// Up and down walk the branch, Home and End jump to its ends, like the arrows in any list of links.
	function onkeydown(e: KeyboardEvent) {
		const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
		const me = e.currentTarget as HTMLAnchorElement;
		const links = [...me.parentElement!.querySelectorAll('a')];
		const i = links.indexOf(me);
		const to = e.key === 'Home' ? 0 : e.key === 'End' ? links.length - 1 : step ? i + step : -1;
		if (to < 0 || to >= links.length) return;
		e.preventDefault();
		links[to].focus();
	}
</script>

<div class="sub" role="group" aria-label={label} style:--tint={color}>
	<svg {width} height={rows.length * H} aria-hidden="true">
		{#each rows as r, i (r.item.href)}
			<path d={path(r, i)} class="base" />
		{/each}
		{#each rows as r, i (r.item.href)}
			<path d={lit(r, i)} pathLength="1" class="lit peek" class:on={hover === i && i !== at} />
		{/each}
		{#each rows as r, i (r.item.href)}
			<path d={lit(r, i)} pathLength="1" class="lit" class:cur={i === at} style:--tint={r.item.color} />
		{/each}
	</svg>
	{#each rows as r, i (r.item.href)}
		<a
			href={r.item.href}
			class:on={i === at}
			aria-current={r.item.current ? 'location' : undefined}
			onpointerenter={() => (hover = i)}
			onpointerleave={() => (hover = -1)}
			onfocus={() => (hover = i)}
			onblur={() => (hover = -1)}
			style:padding-left="{nodeX(r.depth) + 9}px"
			{onkeydown}
			onclick={r.item.onclick}
		>
			{#if r.item.icon}<Icon name={r.item.icon} size={15} />{/if}<span class="name">{r.item.label}</span>{#if r.item.count != null}<span class="count num">{r.item.count}</span>{/if}
		</a>
	{/each}
</div>

<style>
	.sub {
		--tint: var(--muted);
		position: relative;
		display: flex;
		flex-direction: column;
		margin: 0 0 4px 16px;
	}
	svg {
		position: absolute;
		left: 0;
		top: 0;
		overflow: visible;
		pointer-events: none;
	}
	path {
		fill: none;
		stroke-width: 1.5;
		stroke-linejoin: round;
		transition: stroke 0.2s ease-out;
	}
	path.base {
		stroke: var(--line-strong);
	}
	/* the lit path is drawn in from the top of the rail, round the corner and out to the link, and drawn back out when the link stops being current */
	path.lit {
		stroke: var(--tint);
		stroke-dasharray: 1 1;
		stroke-dashoffset: 1;
		/* going out: an even, unhurried pull back up the rail (an ease-out would be over in a blink) */
		transition: stroke-dashoffset 0.42s cubic-bezier(0.65, 0, 0.35, 1);
	}
	/* coming in: quick off the mark, settling at the link */
	path.lit.cur,
	path.peek.on {
		stroke-dashoffset: 0;
		transition: stroke-dashoffset 0.3s var(--ease-out-expo, cubic-bezier(0.16, 1, 0.3, 1));
	}
	/* the preview: the same line, a shade quieter */
	path.peek {
		stroke: color-mix(in srgb, var(--muted) 50%, var(--line-strong));
	}
	a {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 32px;
		padding-right: 8px;
		border-radius: 8px;
		font-size: 13px;
		font-weight: 500;
		color: var(--muted);
		text-decoration: none;
		transition:
			background-color 0.15s ease-out,
			color 0.15s ease-out;
	}
	a:hover {
		background: var(--hover);
		color: var(--text);
	}
	a.on {
		color: var(--text);
		font-weight: 600;
	}
	a :global(svg) {
		flex: none;
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.count {
		margin-left: 8px;
		font-size: 12px;
		font-weight: 500;
		color: var(--faint);
	}
	a.on .count {
		color: var(--muted);
	}
	@media (prefers-reduced-motion: reduce) {
		a,
		path.lit,
		path.lit.cur,
		path.peek.on {
			transition: none;
		}
	}
</style>

<!-- styles injected by the script, not a CSS file: every stylesheet the first route links holds back the first paint -->
<svelte:options css="injected" />

<script lang="ts">
	// The one tooltip. Wrap the element it describes (it must be the first element inside); the wrapper adds no box.
	// WCAG 2.2 SC 1.4.13: it shows on hover and on keyboard focus (and on a long press for touch), the pointer can move
	// onto it, it stays until the pointer or focus leaves, and Esc dismisses it without moving anything. It holds text
	// only: no buttons or links. This wrapper only registers its content: the popover itself is TipHost.svelte, one
	// for the whole page (and one per modal dialog), filled in for the trigger hovered or focused.
	//
	//   <Tooltip text="Close" shortcut="Esc"><button aria-label="Close">…</button></Tooltip>
	//   <Tooltip>{#snippet tip()}…rich content…{/snippet}<span class="dots">…</span></Tooltip>
	//
	// Many small cells (a year of days, a week's bars) get ONE tooltip, not one each: wrap the group, mark each
	// cell `data-tip="its text"` and pass `cells="[data-tip]"`. The group is a single tab stop; the arrow keys move
	// between the cells (by `cols` for left and right, one for up and down), and the tip follows the active cell.
	//
	//   <Tooltip cells="[data-tip]" cols={7}><div>{#each days as d}<i data-tip={d.text}></i>{/each}</div></Tooltip>
	import { untrack, type Snippet } from 'svelte';
	import { tipped } from '#lib/tooltip.js';

	let {
		text,
		shortcut,
		tip,
		children,
		compact = text !== undefined && !tip,
		cells,
		cols = 1
	}: {
		/** A short plain line. */
		text?: string;
		/** A key shown after the text, e.g. "Esc". */
		shortcut?: string;
		/** Rich content in place of `text` (the board's difficulty, project and wait tips). */
		tip?: Snippet;
		children: Snippet;
		/** Tighter padding for a one-line action name. On by default for `text`. */
		compact?: boolean;
		/** Cell mode: a selector for the cells inside; each carries its text in `data-tip`. */
		cells?: string;
		/** Cell mode: how far left and right move (a grid whose columns are weeks of 7 days); up and down always move one. */
		cols?: number;
	} = $props();

	// A list can hold hundreds of tooltips, so a plain one sets up nothing but its registration: the wrapper is
	// found by the attachment, and the cell mode's effect and key handling exist only in cell mode.
	let wrap: HTMLElement | undefined;
	const all = () => (cells && wrap ? [...wrap.querySelectorAll<HTMLElement>(cells)] : []);
	const register = tipped(() => ({ text, shortcut, tip, compact, cells }));
	const attach = (node: HTMLElement) => {
		wrap = node;
		return register(node);
	};

	// Cell mode: every cell is named for a screen reader and only one is in the tab order (roving tabindex).
	// A tooltip is in cell mode or not for its whole life (every caller passes a fixed selector).
	if (untrack(() => cells))
		$effect(() => {
			const list = all();
			const at = list.find((c) => c.tabIndex === 0) ?? list[0];
			for (const c of list) {
				c.tabIndex = c === at ? 0 : -1;
				// a list item keeps its role (and reads its own text); anything else becomes a named image
				if (c.tagName !== 'LI') {
					c.setAttribute('role', 'img');
					c.setAttribute('aria-label', c.dataset.tip ?? '');
				}
			}
		});
	function arrows(e: KeyboardEvent) {
		if (!cells || e.ctrlKey || e.metaKey || e.altKey) return;
		const list = all();
		const i = list.indexOf((e.target as Element).closest(cells) as HTMLElement);
		const step = { ArrowLeft: -cols, ArrowRight: cols, ArrowUp: -1, ArrowDown: 1 }[e.key];
		const to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : step === undefined || i < 0 ? -1 : Math.min(Math.max(i + step, 0), list.length - 1);
		if (to < 0) return;
		e.preventDefault();
		list[to].focus();
	}
	// the focused cell is the group's one tab stop
	function rove(e: FocusEvent) {
		const at = cells && (e.target as Element).closest(cells);
		if (at instanceof HTMLElement) for (const c of all()) c.tabIndex = c === at ? 0 : -1;
	}
</script>

<span class="tt" role="presentation" data-tipped onkeydown={arrows} onfocusin={rove} {@attach attach}>
	{@render children()}
</span>

<style>
	.tt {
		display: contents;
	}
</style>

<script lang="ts">
	// The one tooltip. Wrap the element it describes (it must be the first element inside); the wrapper adds no box.
	// WCAG 2.2 SC 1.4.13: it shows on hover and on keyboard focus (and on a long press for touch), the pointer can move
	// onto it, it stays until the pointer or focus leaves, and Esc dismisses it without moving anything. It holds text
	// only: no buttons or links. The rules live in tooltip.ts; this file is the DOM around them. Like Select.svelte
	// it is a native popover (top layer: never clipped by a card or a dialog).
	//
	//   <Tooltip text="Close" shortcut="Esc"><button aria-label="Close">…</button></Tooltip>
	//   <Tooltip>{#snippet tip()}…rich content…{/snippet}<span class="dots">…</span></Tooltip>
	//
	// Many small cells (a year of days, a week's bars) get ONE tooltip, not one each: wrap the group, mark each
	// cell `data-tip="its text"` and pass `cells="[data-tip]"`. The group is a single tab stop; the arrow keys move
	// between the cells (by `cols` for left and right, one for up and down), and the tip follows the active cell.
	//
	//   <Tooltip cells="[data-tip]" cols={7}><div>{#each days as d}<i data-tip={d.text}></i>{/each}</div></Tooltip>
	import type { Snippet } from 'svelte';
	import { createTip, escapeTip } from '#lib/tooltip.js';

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

	/** A trigger wider than this anchors its tip at the pointer. */
	const WIDE = 160;
	/** How far (px) its trigger may move before a tip goes: the page's own fade-in shifts everything a few px (6 at most). */
	const DRIFT = 12;
	const id = $props.id();
	let wrap = $state<HTMLElement>();
	let pop = $state<HTMLElement>();
	let open = $state(false);
	let below = $state(false);
	let notch = $state(14);
	// Where the pointer came in: a wide trigger (a progress bar the width of a card) puts its tip there, not at its middle.
	let pointerX: number | null = null;
	let active = $state<HTMLElement>();
	const shown = $derived(cells ? (active?.dataset.tip ?? '') : text);
	// no text, no tip: a caller may pass an optional hint
	const off = $derived(!tip && !cells && !text);

	// Nothing but the wrapper is built until the trigger is first hovered, focused or long-pressed: a busy page holds
	// hundreds of tips, and building every one's popover and controller cost more than half of the calendar's render.
	// Cell mode is one tip for a whole group, and names its cells for a screen reader from the start.
	let armed = $state(false);
	const live = $derived(armed || !!cells);
	let tipCtl: ReturnType<typeof createTip> | undefined;
	const ctl = () =>
		(tipCtl ??= ((armed = true),
		createTip((o) => {
			open = o;
			// the popover itself is shown once it exists (see the effect below): on a first visit it is built in this very update
			if (!o && pop?.matches(':popover-open')) pop.hidePopover();
		})));
	// A trigger that goes away with its tip open (a button that moves the ticket) must not leave it in the registry,
	// or the next Esc would be spent on a tip nobody can see.
	$effect(() => () => tipCtl?.close());
	const trigger = () => (cells ? active : (wrap?.firstElementChild as HTMLElement | null)) ?? null;
	const cellOf = (n: EventTarget | null) => (cells && n instanceof Element ? (n.closest(cells) as HTMLElement | null) : null);
	const all = () => (cells && wrap ? [...wrap.querySelectorAll<HTMLElement>(cells)] : []);

	// Cell mode: every cell is named for a screen reader and only one is in the tab order (roving tabindex).
	$effect(() => {
		if (!cells) return;
		const list = all();
		const at = active && list.includes(active) ? active : list[0];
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
		const i = list.indexOf(cellOf(e.target) as HTMLElement);
		const step = { ArrowLeft: -cols, ArrowRight: cols, ArrowUp: -1, ArrowDown: 1 }[e.key];
		const to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : step === undefined || i < 0 ? -1 : Math.min(Math.max(i + step, 0), list.length - 1);
		if (to < 0) return;
		e.preventDefault();
		list[to].focus();
	}

	// Link the trigger to the tip. A trigger already named by the very same text (an icon button) is left alone,
	// or a screen reader would say it twice.
	$effect(() => {
		const el = trigger();
		if (!el || !live) return;
		if (cells || (text !== undefined && el.getAttribute('aria-label') === text)) return;
		el.setAttribute('aria-describedby', id);
		return () => el.removeAttribute('aria-describedby');
	});

	// Above the trigger, below when there is no room, always inside the viewport; the notch points at the trigger.
	function place() {
		const el = trigger();
		if (!el || !pop) return;
		const t = el.getBoundingClientRect();
		pop.style.maxWidth = `${Math.min(280, innerWidth - 16)}px`;
		const { width: w, height: h } = pop.getBoundingClientRect();
		below = t.top - 10 - h < 8;
		const mid = pointerX !== null && t.width > WIDE ? Math.min(Math.max(pointerX, t.left), t.right) : t.left + t.width / 2;
		const left = Math.min(Math.max(8, mid - 24), innerWidth - w - 8);
		pop.style.left = `${left}px`;
		pop.style.top = `${below ? t.bottom + 10 : t.top - 10 - h}px`;
		notch = Math.min(Math.max(10, mid - left - 4), w - 18);
	}

	const mine = (n: EventTarget | null) => n instanceof Node && (!!wrap?.contains(n) || !!pop?.contains(n));
	// Moving between the trigger's own parts is not leaving it. Moving onto the tip is: the tip holds it open from there.
	const within = (n: EventTarget | null) => n instanceof Node && !!wrap?.contains(n);
	let press: ReturnType<typeof setTimeout> | undefined;
	let held = false;

	// Touch has no hover: a long press shows it, and the click that would follow is swallowed.
	function down(e: PointerEvent) {
		if (off || e.pointerType !== 'touch') return;
		held = false;
		clearTimeout(press);
		press = setTimeout(() => ((held = true), ctl().tap()), 500);
	}
	const up = () => clearTimeout(press);

	$effect(() => {
		if (!open || !pop) return;
		if (!pop.matches(':popover-open')) pop.showPopover();
		place();
		const onkey = (e: KeyboardEvent) => escapeTip(e);
		const away = (e: PointerEvent) => !mine(e.target) && ctl().outside();
		addEventListener('keydown', onkey, true);
		addEventListener('pointerdown', away, true);
		addEventListener('resize', place);
		// What it points at moved (a scroll, a card sliding to another column, a list re-sorting): a tip left behind
		// would point at nothing, so it goes. It comes back with the next hover or focus.
		const at = trigger()?.getBoundingClientRect();
		let frame = requestAnimationFrame(function watch() {
			const now = trigger()?.getBoundingClientRect();
			if (at && now && (Math.abs(now.left - at.left) > DRIFT || Math.abs(now.top - at.top) > DRIFT)) return ctl().close();
			frame = requestAnimationFrame(watch);
		});
		return () => {
			cancelAnimationFrame(frame);
			removeEventListener('keydown', onkey, true);
			removeEventListener('pointerdown', away, true);
			removeEventListener('resize', place);
		};
	});
</script>

<span
	bind:this={wrap}
	class="tt"
	role="presentation"
	onpointerover={(e) => {
		if (off || e.pointerType === 'touch') return;
		pointerX = e.clientX;
		if (cells) {
			const c = cellOf(e.target);
			if (c) {
				active = c;
				ctl().enterTrigger();
			} else ctl().leaveTrigger();
		} else if (!within(e.relatedTarget)) ctl().enterTrigger();
	}}
	onpointerout={(e) => e.pointerType !== 'touch' && !within(e.relatedTarget) && ctl().leaveTrigger()}
	onfocusin={(e) => {
		if (off) return;
		pointerX = null;
		if (cells) active = cellOf(e.target) ?? active;
		ctl().focus();
		if (cells) place();
	}}
	onfocusout={() => ctl().blur()}
	onkeydown={arrows}
	onpointerdown={down}
	onpointerup={up}
	onpointercancel={up}
	oncontextmenu={(e) => held && e.preventDefault()}
	onclickcapture={(e) => held && ((held = false), e.preventDefault(), e.stopPropagation())}
>
	{@render children()}
</span>

{#if live}<div
	bind:this={pop}
	{id}
	class="tip"
	class:compact
	class:below
	style:--nx="{notch}px"
	popover="manual"
	role="tooltip"
	onpointerenter={() => ctl().enterTip()}
	onpointerleave={() => ctl().leaveTip()}
>
	<!-- only while open: a board of cards would otherwise hold a hidden copy of every tip in the page -->
	{#if open}{#if tip}{@render tip()}{:else}{shown}{#if shortcut}<kbd>{shortcut}</kbd>{/if}{/if}{/if}
</div>{/if}

<style>
	.tt {
		display: contents;
	}
	.tip {
		position: fixed;
		inset: auto;
		margin: 0;
		width: max-content;
		padding: 8px 10px;
		box-sizing: border-box;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		background: var(--raised);
		color: var(--text);
		box-shadow: var(--shadow-pop);
		font-size: 12.5px;
		line-height: 1.4;
		font-weight: 400;
		text-align: left;
		text-transform: none;
		letter-spacing: 0;
		overflow: visible;
		transition: opacity 0.12s ease, display 0.12s allow-discrete, overlay 0.12s allow-discrete;
	}
	.tip:not(:popover-open) {
		opacity: 0;
	}
	@starting-style {
		.tip:popover-open {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tip {
			transition: none;
		}
	}
	.tip.compact {
		padding: 4px 8px;
		font-size: 12px;
		border-radius: 6px;
	}
	/* the notch: a rotated square showing only its two outer borders */
	.tip::after {
		content: '';
		position: absolute;
		left: var(--nx);
		bottom: -5px;
		width: 8px;
		height: 8px;
		background: var(--raised);
		border: solid var(--line-strong);
		border-width: 0 1px 1px 0;
		transform: rotate(45deg);
	}
	.tip.below::after {
		bottom: auto;
		top: -5px;
		border-width: 1px 0 0 1px;
	}
	/* a bridge over the 10px gap, so the pointer can cross from the trigger to the tip without leaving both */
	.tip::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		bottom: -12px;
		height: 12px;
	}
	.tip.below::before {
		bottom: auto;
		top: -12px;
	}
	/* shared look of the rich tips: a bold first line, a muted second, the board's dots and wait lists */
	.tip :global(.h) {
		display: flex;
		align-items: center;
		gap: 7px;
		font-weight: 600;
	}
	/* a project's or label's colour, written out beside its name so it is never the only signal */
	.tip :global(.sw) {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 2px;
	}
	.tip :global(.sw.round) {
		border-radius: 50%;
	}
	.tip :global(.sub) {
		margin-top: 2px;
		color: var(--muted);
	}
	.tip :global(.big) {
		display: inline-flex;
		gap: 5px;
	}
	.tip :global(.big i) {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--line-strong);
	}
	.tip :global(.big i.on) {
		background: var(--text);
	}
	.tip :global(ul) {
		margin: 4px 0 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 3px;
		color: var(--muted);
	}
	kbd {
		margin-left: 8px;
		padding: 0 5px;
		border: 1px solid var(--line-strong);
		border-radius: 4px;
		background: var(--bg);
		color: var(--muted);
		font: inherit;
		font-size: 11px;
	}
</style>

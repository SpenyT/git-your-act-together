<!-- styles injected by the script, not a CSS file: every stylesheet the first route links holds back the first paint -->
<svelte:options css="injected" />

<script lang="ts">
	// The one tooltip popover. Every <Tooltip> only registers its wrapper (tooltip.ts `tips`); this host listens on the
	// document, fills itself in with the hovered or focused trigger's content and moves next to it. A busy board holds
	// thousands of hints, and building a component, its state and its popover for each cost more than half a render.
	// The root layout mounts one. A modal dialog mounts its own inside it: showModal() makes everything outside the
	// dialog inert, so a tip from the page's host could not be hovered (WCAG 2.2 SC 1.4.13). A dialog without one falls
	// back to the page's host.
	// The rules (when it opens and closes, Esc, one at a time) live in tooltip.ts; this file is the DOM around them.
	import { flushSync } from 'svelte';
	import { createTip, escapeTip, tips } from '#lib/tooltip.js';

	/** A trigger wider than this anchors its tip at the pointer. */
	const WIDE = 160;
	/** How far (px) its trigger may move before a tip goes: the page's own fade-in shifts everything a few px (6 at most). */
	const DRIFT = 12;
	const id = $props.id();
	let pop = $state<HTMLElement>();
	/** The active <Tooltip> wrapper, and in cell mode its active cell. */
	let wrap = $state<HTMLElement | null>(null);
	let cell = $state<HTMLElement | null>(null);
	let open = $state(false);
	let below = $state(false);
	let notch = $state(14);
	// Where the pointer came in: a wide trigger (a progress bar the width of a card) puts its tip there, not at its middle.
	let pointerX: number | null = null;

	const c = $derived(wrap ? tips.get(wrap)?.() : undefined);
	const compact = $derived(c?.compact ?? (c?.text !== undefined && !c?.tip));
	const trigger = () => (c?.cells ? cell : (wrap?.firstElementChild as HTMLElement | null)) ?? null;

	const ctl = createTip((o) => {
		open = o;
		if (o) return;
		if (pop?.matches(':popover-open')) pop.hidePopover();
		describe(null);
	});

	// Only the trigger whose tip is open points at it: the host's text belongs to that one alone. A trigger already
	// named by the very same text (an icon button) is left alone, or a screen reader would say it twice.
	let described: HTMLElement | null = null;
	function describe(el: HTMLElement | null) {
		if (el === described) return;
		described?.removeAttribute('aria-describedby');
		described = null;
		if (!el || c?.cells || (c?.text !== undefined && el.getAttribute('aria-label') === c.text)) return;
		el.setAttribute('aria-describedby', id);
		described = el;
	}

	/** The registered wrapper around a node, if this host serves it and it has something to say. */
	function wrapOf(n: EventTarget | null) {
		const w = n instanceof Element ? (n.closest('[data-tipped]') as HTMLElement | null) : null;
		const t = w && tips.get(w)?.();
		if (!w || !t || !(t.tip || t.cells || t.text)) return null;
		const d = w.closest('dialog');
		const scope = pop?.parentElement?.closest('dialog') ?? null;
		return d === scope || (!scope && !d?.querySelector('[data-tip-host]')) ? w : null;
	}
	const cellIn = (w: HTMLElement, n: EventTarget | null) => {
		const sel = tips.get(w)?.().cells;
		const at = sel && n instanceof Element ? (n.closest(sel) as HTMLElement | null) : null;
		return at && w.contains(at) ? at : null;
	};
	/** Another trigger takes the host: the last one's tip closes first (only one is open at a time). */
	function take(w: HTMLElement, at: HTMLElement | null) {
		if (w !== wrap) ctl.close();
		wrap = w;
		cell = at;
	}
	const inside = (w: HTMLElement | null, n: EventTarget | null) => !!w && n instanceof Node && w.contains(n);
	const mine = (n: EventTarget | null) => inside(wrap, n) || inside(pop ?? null, n);

	function over(e: PointerEvent) {
		const w = e.pointerType === 'touch' ? null : wrapOf(e.target);
		if (!w) return;
		pointerX = e.clientX;
		if (!tips.get(w)?.().cells) {
			// moving between the trigger's own parts is not a new visit
			if (w === wrap && inside(w, e.relatedTarget)) return;
			take(w, null);
			ctl.enterTrigger();
			return;
		}
		const at = cellIn(w, e.target);
		if (!at) return w === wrap && ctl.leaveTrigger();
		take(w, at);
		ctl.enterTrigger();
	}
	// Moving onto the tip is leaving the trigger: the tip holds it open from there.
	const out = (e: PointerEvent) => e.pointerType !== 'touch' && inside(wrap, e.target) && !inside(wrap, e.relatedTarget) && ctl.leaveTrigger();
	function focusin(e: FocusEvent) {
		const w = wrapOf(e.target);
		if (!w) return;
		pointerX = null;
		take(w, cellIn(w, e.target) ?? (w === wrap ? cell : null));
		ctl.focus();
		// the content and aria-describedby are in place before a screen reader reads the focused element
		flushSync();
	}
	const focusout = (e: FocusEvent) => inside(wrap, e.target) && ctl.blur();

	// Touch has no hover: a long press shows it, and the click that would follow is swallowed.
	let press: ReturnType<typeof setTimeout> | undefined;
	let held = false;
	function down(e: PointerEvent) {
		held = false;
		clearTimeout(press);
		const w = e.pointerType === 'touch' ? wrapOf(e.target) : null;
		if (!w) return;
		const at = cellIn(w, e.target);
		press = setTimeout(() => ((held = true), take(w, at), ctl.tap()), 500);
	}
	const up = () => clearTimeout(press);
	const swallow = (e: Event) => held && (e.preventDefault(), e.type === 'click' && ((held = false), e.stopPropagation()));

	$effect(() => {
		const on: [string, (e: never) => unknown][] = [
			['pointerover', over],
			['pointerout', out],
			['focusin', focusin],
			['focusout', focusout],
			['pointerdown', down],
			['pointerup', up],
			['pointercancel', up],
			['contextmenu', swallow],
			['click', swallow]
		];
		for (const [t, f] of on) document.addEventListener(t, f as (e: Event) => void, true);
		return () => {
			for (const [t, f] of on) document.removeEventListener(t, f as (e: Event) => void, true);
			clearTimeout(press);
			ctl.close();
		};
	});

	// Above the trigger, below when there is no room, always inside the viewport; the notch points at the trigger.
	function place(el: HTMLElement) {
		if (!pop) return;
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

	$effect(() => {
		const el = open ? trigger() : null;
		if (!el || !pop) return;
		if (!pop.matches(':popover-open')) pop.showPopover();
		describe(el);
		place(el);
		const onkey = (e: KeyboardEvent) => escapeTip(e);
		const away = (e: PointerEvent) => !mine(e.target) && ctl.outside();
		const resize = () => place(el);
		addEventListener('keydown', onkey, true);
		addEventListener('pointerdown', away, true);
		addEventListener('resize', resize);
		// What it points at moved (a scroll, a card sliding to another column, a list re-sorting) or went away: a tip
		// left behind would point at nothing, so it goes. It comes back with the next hover or focus.
		const at = el.getBoundingClientRect();
		let frame = requestAnimationFrame(function watch() {
			const now = el.getBoundingClientRect();
			if (!el.isConnected || Math.abs(now.left - at.left) > DRIFT || Math.abs(now.top - at.top) > DRIFT) return ctl.close();
			frame = requestAnimationFrame(watch);
		});
		return () => {
			cancelAnimationFrame(frame);
			removeEventListener('keydown', onkey, true);
			removeEventListener('pointerdown', away, true);
			removeEventListener('resize', resize);
		};
	});
</script>

<div
	bind:this={pop}
	{id}
	class="tip"
	class:compact
	class:below
	style:--nx="{notch}px"
	popover="manual"
	role="tooltip"
	data-tip-host
	onpointerenter={() => ctl.enterTip()}
	onpointerleave={() => ctl.leaveTip()}
>
	<!-- empty while closed: a trigger described by it must not read another's hint -->
	{#if open && c}{#if c.tip}{@render c.tip()}{:else}{c.cells ? (cell?.dataset.tip ?? '') : c.text}{#if c.shortcut}<kbd>{c.shortcut}</kbd>{/if}{/if}{/if}
</div>

<style>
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

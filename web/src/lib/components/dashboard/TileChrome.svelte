<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from '../Icon.svelte';
	import { glide } from '#lib/animate.js';
	import { COLUMNS, GAP, ROW, move, nudge, remove, resize, shape, visible, type Device, type Slot } from './cards.js';

	/**
	 * What sits over one tile while Today is being arranged: a handle to drag by, a corner to resize
	 * from, earlier/later/remove buttons, and the arrow keys. It only ever asks for a new list (`set`,
	 * live while dragging) and says when a change is done (`commit`, which saves once and can be undone).
	 */
	let {
		cell,
		list,
		device,
		name,
		set,
		commit,
		lift
	}: {
		cell: Slot;
		list: Slot[];
		device: Device;
		name: string;
		set: (next: Slot[]) => void;
		commit: (before: Slot[], label: string, loud?: boolean) => void;
		lift: (id: string | null) => void;
	} = $props();

	let root: HTMLElement;
	const tile = () => root.parentElement as HTMLElement;
	const grid = () => tile().parentElement as HTMLElement;
	const shown = $derived(visible(list));
	const at = $derived(shown.findIndex((s) => s.id === cell.id));
	// the size badge pops when the size changes, and shakes when a limit says no
	let shake = $state(0);
	let no = $state(false);

	/** A change that is complete in one step (a key, a button): apply it, save it, keep the focus where it was. */
	async function change(next: Slot[], label: string, loud = false) {
		const was = document.activeElement as HTMLElement | null;
		const before = list;
		set(next);
		commit(before, label, loud);
		await tick();
		if (was?.isConnected) was.focus({ preventScroll: true });
	}
	const earlier = () => change(nudge(list, cell.id, -1), m.layout_moved({ card: name }));
	const later = () => change(nudge(list, cell.id, 1), m.layout_moved({ card: name }));
	const take = () => change(remove(list, cell.id), m.layout_removed({ card: name }), true);

	function refuse() {
		no = true;
		shake++;
	}

	function key(e: KeyboardEvent) {
		if (e.target !== root || e.altKey || e.ctrlKey || e.metaKey) return;
		const k = e.key;
		if (k.startsWith('Arrow') && e.shiftKey) {
			const w = cell.w + (k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0);
			const h = cell.h + (k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0);
			const now = resize(list, cell.id, device, w, h).find((s) => s.id === cell.id)!;
			if (now.w === cell.w && now.h === cell.h) refuse();
			else void change(resize(list, cell.id, device, w, h), m.layout_resized({ card: name }));
		} else if (k === 'ArrowLeft' || k === 'ArrowUp') void earlier();
		else if (k === 'ArrowRight' || k === 'ArrowDown') void later();
		else if (k === 'Delete' || k === 'Backspace') void take();
		else return;
		e.preventDefault();
	}

	// Dragging. The tile follows the pointer by transform alone (no layout work); when the pointer is
	// over another tile, the list is re-ordered live and the others glide aside (the page animates them).
	let drag: { pid: number; x0: number; y0: number; gx: number; gy: number; x: number; y: number; started: boolean; before: Slot[]; moved: number; raf: number; last?: Slot['id'] } | null = null;

	// While a pointer drags or resizes this tile, no tile's size is animated (see glide in animate.ts).
	let holding = false;
	function hold(on: boolean) {
		if (on === holding) return;
		holding = on;
		glide.held += on ? 1 : -1;
	}
	onDestroy(() => {
		hold(false);
		removeEventListener('pointermove', over);
		removeEventListener('pointerup', drop);
		removeEventListener('pointercancel', drop);
	});

	function down(e: PointerEvent) {
		const t = e.target as HTMLElement;
		if (e.button !== 0 || t.closest('button, .resize')) return;
		if (e.pointerType === 'touch' && !t.closest('.grip')) return; // the rest of a tile still scrolls the page
		const r = tile().getBoundingClientRect();
		drag = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, gx: e.clientX - r.left, gy: e.clientY - r.top, x: e.clientX, y: e.clientY, started: false, before: list, moved: 0, raf: 0 };
		// Followed on the window, not by pointer capture: when the list is re-ordered the tile's own node can
		// be moved in the page, which drops the capture, and the release would then never arrive here.
		addEventListener('pointermove', over);
		addEventListener('pointerup', drop);
		addEventListener('pointercancel', drop);
	}
	function over(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pid) return;
		drag.x = e.clientX;
		drag.y = e.clientY;
		if (!drag.started && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) > 4) {
			drag.started = true;
			hold(true);
			lift(cell.id);
			frame();
		}
	}
	function frame() {
		const d = drag;
		if (!d?.started) return;
		// near the top or bottom edge of the screen the page scrolls on its own
		if (d.y < 90) scrollBy(0, -Math.ceil((90 - d.y) / 6));
		else if (d.y > innerHeight - 90) scrollBy(0, Math.ceil((d.y - (innerHeight - 90)) / 6));
		const el = tile();
		const g = grid().getBoundingClientRect();
		const x = d.x - g.left;
		const y = d.y - g.top;
		el.style.transform = `translate3d(${x - d.gx - el.offsetLeft}px, ${y - d.gy - el.offsetTop}px, 0) ${prefersReducedMotion.current ? '' : 'scale(1.02)'}`;
		const now = performance.now();
		if (now - d.moved > 150) {
			// Which tile's place is under the pointer (offsets are where tiles land, not where they glide).
			const hit = (Array.from(grid().children) as HTMLElement[]).find(
				(o) => o.dataset.card && x >= o.offsetLeft && x < o.offsetLeft + o.offsetWidth && y >= o.offsetTop && y < o.offsetTop + o.offsetHeight
			);
			const id = hit?.dataset.card as Slot['id'] | undefined;
			// After a swap the other tile's new place can still be under the pointer, and swapping again
			// would undo it, back and forth. So the tile just swapped with is skipped until the pointer leaves it.
			if (id !== d.last) d.last = undefined;
			if (id && id !== cell.id && id !== d.last) {
				const mv = move(list, cell.id, id);
				if (mv !== list) {
					set(mv);
					d.moved = now;
					d.last = id;
				}
			}
		}
		d.raf = requestAnimationFrame(frame);
	}
	function drop(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pid) return;
		const d = drag;
		drag = null;
		removeEventListener('pointermove', over);
		removeEventListener('pointerup', drop);
		removeEventListener('pointercancel', drop);
		cancelAnimationFrame(d.raf);
		if (!d.started) return;
		hold(false);
		const el = tile();
		const from = el.style.transform;
		el.style.transform = '';
		lift(null);
		if (!prefersReducedMotion.current) el.animate([{ transform: from }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
		commit(d.before, m.layout_moved({ card: name }));
	}

	// Resizing from the corner snaps to whole cells, inside the card's limits.
	let size: { pid: number; before: Slot[] } | null = null;
	function grab(e: PointerEvent) {
		if (e.button !== 0) return;
		e.stopPropagation();
		size = { pid: e.pointerId, before: list };
		hold(true);
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function stretch(e: PointerEvent) {
		if (!size || e.pointerId !== size.pid) return;
		const g = grid().getBoundingClientRect();
		const t = tile();
		const cols = COLUMNS[device];
		const colW = (g.width - GAP * (cols - 1)) / cols;
		const w = Math.round((e.clientX - (g.left + t.offsetLeft) + GAP) / (colW + GAP));
		const h = Math.round((e.clientY - (g.top + t.offsetTop) + GAP) / (ROW + GAP));
		const next = resize(list, cell.id, device, w, h);
		const now = next.find((s) => s.id === cell.id)!;
		if (now.w !== cell.w || now.h !== cell.h) {
			no = false;
			set(next);
		}
		const sh = shape(cell.id, device);
		if ((w > sh.w[1] && cell.w === sh.w[1]) || (h > sh.h[1] && cell.h === sh.h[1]) || (w < sh.w[0] && cell.w === sh.w[0]) || (h < sh.h[0] && cell.h === sh.h[0])) {
			if (!pushing) refuse();
			pushing = true;
		} else pushing = false;
	}
	let pushing = false;
	function release(e: PointerEvent) {
		if (!size || e.pointerId !== size.pid) return;
		const before = size.before;
		size = null;
		pushing = false;
		hold(false);
		commit(before, m.layout_resized({ card: name }));
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	class="chrome"
	bind:this={root}
	role="group"
	tabindex="0"
	aria-label={m.layout_card_label({ card: name, w: cell.w, h: cell.h })}
	onkeydown={key}
	onpointerdown={down}
>
	<div class="top">
		<span class="grip" title={m.layout_drag({ card: name })}>
			<svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true"><g fill="currentColor"><circle cx="2.5" cy="2.5" r="1.3" /><circle cx="7.5" cy="2.5" r="1.3" /><circle cx="2.5" cy="7" r="1.3" /><circle cx="7.5" cy="7" r="1.3" /><circle cx="2.5" cy="11.5" r="1.3" /><circle cx="7.5" cy="11.5" r="1.3" /></g></svg>
			<b>{name}</b>
		</span>
		<span class="sp"></span>
		<button class="ib" aria-label={m.layout_earlier({ card: name })} disabled={at <= 0} onclick={earlier}><Icon name="left" size={14} /></button>
		<button class="ib" aria-label={m.layout_later({ card: name })} disabled={at >= shown.length - 1} onclick={later}><Icon name="right" size={14} /></button>
		<button class="ib" aria-label={m.layout_remove({ card: name })} onclick={take}><Icon name="x" size={14} /></button>
	</div>
	<div class="foot">
		{#key `${cell.w}x${cell.h}:${shake}`}<span class="size" class:shake={no}>{cell.w} × {cell.h}</span>{/key}
		<span class="resize" title={m.layout_resize({ card: name })} onpointerdown={grab} onpointermove={stretch} onpointerup={release} onpointercancel={release} role="presentation">
			<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M10 4 4 10M10 8 8 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
		</span>
	</div>
</div>

<style>
	.chrome {
		position: absolute;
		inset: 0;
		z-index: 2;
		border: 2px dashed color-mix(in srgb, var(--accent-text) 45%, transparent);
		border-radius: 12px;
		background: color-mix(in srgb, var(--accent) 5%, transparent);
		cursor: grab;
		outline: none;
		touch-action: pan-y;
		user-select: none;
		animation: show 0.18s var(--ease-out-expo) both;
	}
	.chrome:hover {
		background: color-mix(in srgb, var(--accent) 9%, transparent);
	}
	.chrome:focus-visible {
		border-style: solid;
		border-color: var(--accent-text);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-text) 22%, transparent);
	}
	:global(.lift) .chrome {
		cursor: grabbing;
		border-style: solid;
	}
	/* the card's own header sits under this strip, so the controls never run into its text */
	.top {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 8px;
		min-width: 0;
		border-radius: 10px 10px 0 0;
		background: linear-gradient(to bottom, var(--surface) 70%, transparent);
	}
	.sp {
		flex: 1;
	}
	.grip {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		min-width: 0;
		height: 28px;
		padding: 0 12px 0 10px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: var(--surface);
		box-shadow: var(--shadow-pop);
		color: var(--muted);
		font-size: 12px;
		touch-action: none;
	}
	.grip b {
		color: var(--text);
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ib {
		flex: none;
		width: 28px;
		height: 28px;
		display: grid;
		place-items: center;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--muted);
		cursor: pointer;
		transition:
			color 0.15s ease-out,
			transform 0.15s var(--ease-out-expo);
	}
	.ib:hover:not(:disabled) {
		color: var(--text);
	}
	.ib:active:not(:disabled) {
		transform: scale(0.92);
	}
	.ib:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.foot {
		position: absolute;
		right: 8px;
		bottom: 8px;
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.size {
		padding: 3px 9px;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		color: var(--text);
		animation: pop 0.2s var(--ease-out-expo);
	}
	.size.shake {
		animation: shake 0.28s ease-out;
	}
	.resize {
		width: 28px;
		height: 28px;
		display: grid;
		place-items: center;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		background: var(--surface);
		color: var(--muted);
		cursor: nwse-resize;
		touch-action: none;
	}
	.resize:hover {
		color: var(--text);
	}
	@keyframes show {
		from {
			opacity: 0;
		}
	}
	@keyframes pop {
		from {
			transform: scale(0.85);
		}
	}
	@keyframes shake {
		25% {
			transform: translateX(-3px);
		}
		75% {
			transform: translateX(3px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.chrome,
		.size {
			animation: none;
		}
	}
</style>

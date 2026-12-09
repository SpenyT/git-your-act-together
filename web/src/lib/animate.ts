import { ui } from '#lib/state/ui.svelte.js';

// When the window was last resized, or a list last got its next piece: neither is a change to the content, so neither animates.
let resizedAt = -Infinity;
if (typeof window !== 'undefined') window.addEventListener('resize', () => (resizedAt = performance.now()));
/** Call before adding the next piece of a list built a batch a frame: the height it adds is not a change to show. */
export const building = () => (resizedAt = performance.now());

/**
 * Animate a block's height when its content makes it grow or shrink, so what sits under it glides
 * instead of snapping. The block is measured after the change, then animated from the old height.
 * By default it is not clipped: a menu hanging out of the block (the commit line's suggestions) stays
 * visible, and the blocks under it paint over any content that is ahead of the animation. A card that
 * is itself the animated block (`clip: true`) is clipped, so its edge grows with it.
 * Off under reduced motion, on the first screen of a session (the entrance has its own motion),
 * and while the window is being resized (that is not content). A card getting a little narrower
 * because the page just grew a scrollbar is content, and animates.
 */
export function smoothHeight(node: HTMLElement, opts: { clip?: boolean; onsize?: (height: number) => void } = {}) {
	const box = () => node.getBoundingClientRect();
	let height = -1; // measured by the first ResizeObserver callback, so mounting forces no layout
	let anim: Animation | undefined;

	function run(from: number, to: number) {
		anim = node.animate(
			{ height: [`${from}px`, `${to}px`], ...(opts.clip && { overflow: ['clip', 'clip'] }) },
			{ duration: 360, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
		);
		anim.onfinish = anim.oncancel = () => {
			anim = undefined;
			// something else changed while it ran: carry on from where it ended
			const now = box().height;
			if (Math.abs(now - to) >= 2) {
				opts.onsize?.(now); // it changed again while it ran (a quick open and close): report where it ended
				run(to, now);
			}
			height = now;
		};
	}

	const ro = new ResizeObserver(([e]) => {
		if (anim) return; // our own animation resizes the block every frame
		const now = e.borderBoxSize[0].blockSize;
		if (height < 0) {
			height = now;
			return opts.onsize?.(now);
		}
		const calm = !matchMedia('(prefers-reduced-motion: reduce)').matches && !ui.intro && performance.now() - resizedAt > 250;
		if (Math.abs(now - height) >= 2 && calm) run(height, now);
		if (Math.abs(now - height) >= 2) opts.onsize?.(now); // the size it is heading for, before it gets there
		height = now;
	});
	ro.observe(node);
	return {
		destroy() {
			ro.disconnect();
			if (anim) anim.onfinish = anim.oncancel = null;
			anim?.cancel();
		}
	};
}

/**
 * A tile whose size is set by the grid (columns and rows spanned) cannot be transitioned by CSS, so
 * when its box changes it is animated from the old width and height to the new ones. The tile's
 * position is not touched: a tile that moves has its own glide (`animate:flip`). Same exceptions as
 * smoothHeight: reduced motion, the first screen, and the window being resized.
 */

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
const last = new WeakMap<HTMLElement, { x: number; y: number; w: number; h: number }>();

/** While a pointer is dragging or resizing a tile, boxes are not resized by animation: the drag measures them. */
export const glide = { held: 0 };

/**
 * Call after the tiles of a grid were laid out again. A tile that is somewhere else than it was slides from
 * where it was, and one whose size changed grows or shrinks from its old size, so a tile pushed down by one
 * that grew, or aside by one being dragged, glides rather than jumps. `skip` is the tile the pointer is
 * carrying. Svelte's `animate:flip` only runs when keyed items are reordered, not when a size change displaces
 * them, and a ResizeObserver cannot see a tile move, which is why this is a function the page calls.
 * A slide that is interrupted carries on from where the tile is drawn. Off under reduced motion, on the first
 * screen, while the window is being resized, and (for size only) while a pointer resizes or drags a tile.
 */
export function glideTiles(grid: HTMLElement, skip: HTMLElement | null, ms: number) {
	const tiles = Array.from(grid.children) as HTMLElement[];
	// A grid just put on the page has nothing to glide from. Measuring it now would force a style and layout
	// pass in the middle of the page being built (~15-20 ms on Today); just after the first paint it is free.
	if (!tiles.some((el) => last.has(el))) {
		requestAnimationFrame(() =>
			setTimeout(() => {
				for (const el of tiles) if (el.isConnected && !last.has(el)) last.set(el, { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
			})
		);
		return;
	}
	const calm = !matchMedia('(prefers-reduced-motion: reduce)').matches && !ui.intro && performance.now() - resizedAt > 250;
	for (const el of tiles) {
		const running = el.getAnimations().filter((a) => a.id === 'glide');
		const drawn = { w: el.offsetWidth, h: el.offsetHeight }; // an earlier slide still shows in these
		const shift = new DOMMatrixReadOnly(getComputedStyle(el).transform);
		for (const a of running) a.cancel();
		const now = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }; // where the layout puts it
		const was = last.get(el);
		last.set(el, now);
		if (!was || !calm || el === skip) continue;
		const from = running.length ? drawn : was;
		const dx = was.x - now.x + (running.length ? shift.e : 0);
		const dy = was.y - now.y + (running.length ? shift.f : 0);
		const resized = !glide.held && (Math.abs(from.w - now.w) >= 2 || Math.abs(from.h - now.h) >= 2);
		if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && !resized) continue;
		el.animate(
			{
				transform: [`translate(${dx}px, ${dy}px)`, 'none'],
				...(resized && { width: [`${from.w}px`, `${now.w}px`], height: [`${from.h}px`, `${now.h}px`] })
			},
			{ id: 'glide', duration: ms, easing: EASE }
		);
	}
}

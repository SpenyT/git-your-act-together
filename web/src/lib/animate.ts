import { ui } from '#lib/state/ui.svelte.js';

// When the window was last resized: that is not content, so it does not animate.
let resizedAt = -Infinity;
if (typeof window !== 'undefined') window.addEventListener('resize', () => (resizedAt = performance.now()));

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
/** While a pointer is dragging or resizing a tile, boxes are not animated: the drag measures them. */
export const glide = { held: 0 };

export function glideBox(node: HTMLElement) {
	let w = -1;
	let h = -1;
	let anim: Animation | undefined;

	function run(fw: number, fh: number, tw: number, th: number) {
		anim = node.animate(
			{ width: [`${fw}px`, `${tw}px`], height: [`${fh}px`, `${th}px`] },
			{ duration: 260, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
		);
		anim.onfinish = anim.oncancel = () => {
			anim = undefined;
			const b = node.getBoundingClientRect(); // the grid may have moved on while it ran
			if (Math.abs(b.width - tw) >= 2 || Math.abs(b.height - th) >= 2) run(tw, th, b.width, b.height);
			w = b.width;
			h = b.height;
		};
	}

	const ro = new ResizeObserver(([e]) => {
		if (anim) return;
		const { inlineSize: nw, blockSize: nh } = e.borderBoxSize[0];
		if (w < 0) {
			w = nw;
			h = nh;
			return;
		}
		const calm = !matchMedia('(prefers-reduced-motion: reduce)').matches && !ui.intro && !glide.held && performance.now() - resizedAt > 250;
		if (calm && (Math.abs(nw - w) >= 2 || Math.abs(nh - h) >= 2)) run(w, h, nw, nh);
		w = nw;
		h = nh;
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

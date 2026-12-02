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
export function smoothHeight(node: HTMLElement, opts: { clip?: boolean } = {}) {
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
			if (Math.abs(now - to) >= 2) run(to, now);
			height = now;
		};
	}

	const ro = new ResizeObserver(([e]) => {
		if (anim) return; // our own animation resizes the block every frame
		const now = e.borderBoxSize[0].blockSize;
		if (height < 0) return void (height = now);
		const calm = !matchMedia('(prefers-reduced-motion: reduce)').matches && !ui.intro && performance.now() - resizedAt > 250;
		if (Math.abs(now - height) >= 2 && calm) run(height, now);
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

import { ui } from '#lib/state/ui.svelte.js';

/**
 * Animate a block's height when its content makes it grow or shrink, so what sits under it glides
 * instead of snapping. The block is measured after the change, then animated from the old height.
 * By default it is not clipped: a menu hanging out of the block (the commit line's suggestions) stays
 * visible, and the blocks under it paint over any content that is ahead of the animation. A card that
 * is itself the animated block (`clip: true`) is clipped, so its edge grows with it.
 * Off under reduced motion, on the first screen of a session (the entrance has its own motion),
 * and when the width changed too (a window resize is not content).
 */
export function smoothHeight(node: HTMLElement, opts: { clip?: boolean } = {}) {
	const box = () => node.getBoundingClientRect();
	let { height, width } = box();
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

	const ro = new ResizeObserver(() => {
		if (anim) return; // our own animation resizes the block every frame
		const now = box();
		const still = Math.abs(now.width - width) < 1 && Math.abs(now.height - height) >= 2;
		const calm = !matchMedia('(prefers-reduced-motion: reduce)').matches && !ui.intro;
		if (still && calm) run(height, now.height);
		({ height, width } = now);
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

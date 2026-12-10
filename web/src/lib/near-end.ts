/**
 * Calls `near` while `mark` is less than `margin` px below the bottom of `root` (the window when null): once the page
 * is laid out, then at most once a frame as anything scrolls, the window resizes or the mark changes size. For lists
 * that build more rows as they near their end.
 *
 * The first check waits for a ResizeObserver, which runs after the browser's own layout: a check in the next frame's
 * requestAnimationFrame came before it, so reading the rects forced the layout of the rows just built. A ResizeObserver
 * skips a 0x0 element, so `mark` needs a size (the board's bar is 1px tall, full width).
 *
 * Not an IntersectionObserver: on a slow CPU Chrome sometimes reported the mark out of reach once, then never again once
 * it came in, and the list stopped growing at its end (e2e/perf.e2e.ts).
 */
export function nearEnd(mark: Element, root: Element | null, margin: number, near: () => void): () => void {
	let frame = 0;
	const check = () => {
		frame = 0;
		const bottom = root ? root.getBoundingClientRect().bottom : innerHeight;
		if (mark.getBoundingClientRect().top < bottom + margin) near();
	};
	const on = () => (frame ||= requestAnimationFrame(check));
	// scroll events don't bubble: caught on the way down, whichever box scrolls
	document.addEventListener('scroll', on, { capture: true, passive: true });
	addEventListener('resize', on);
	const ro = new ResizeObserver(check);
	ro.observe(mark);
	return () => {
		document.removeEventListener('scroll', on, { capture: true });
		removeEventListener('resize', on);
		cancelAnimationFrame(frame);
		ro.disconnect();
	};
}

/**
 * Calls `near` while `mark` is less than `margin` px below the bottom of `root` (the window when null): once now, then
 * at most once a frame as anything scrolls or the window resizes. For lists that build more rows as they near their end.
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
	on();
	return () => {
		document.removeEventListener('scroll', on, { capture: true });
		removeEventListener('resize', on);
		cancelAnimationFrame(frame);
	};
}

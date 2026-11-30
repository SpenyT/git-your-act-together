// Scroll-driven motion for the landing page, built on two shared IntersectionObservers (one
// observer each for the whole page, not one per element).
//
//   use:reveal   an element eases in the first time it scrolls into view. It is only hidden once
//                the page is running in a browser, and never if it is already on screen, so
//                crawlers, no-JS visitors and the first paint always see the real content.
//   use:live     a looping illustration runs only while it is on screen (and starts from its
//                beginning when it arrives), instead of burning frames below the fold.
//   use:anchors  in-page links glide to their section instead of jumping.
//
// All of it is skipped for visitors who ask for reduced motion.
import { replaceState } from '$app/navigation';

const still = () => typeof matchMedia === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches;

let revealer: IntersectionObserver | undefined;
function revealObserver() {
	return (revealer ??= new IntersectionObserver(
		(entries) => {
			for (const e of entries) {
				if (!e.isIntersecting) continue;
				const el = e.target as HTMLElement;
				revealer!.unobserve(el);
				el.dataset.rv = 'in';
				// hand the element back to its normal styles once the transition is over
				setTimeout(() => {
					delete el.dataset.rv;
					el.style.removeProperty('--d');
				}, 1400);
			}
		},
		{ threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
	));
}

/** Ease an element in when it first scrolls into view. `step` staggers siblings (70ms each). */
export function reveal(node: HTMLElement, step = 0) {
	if (still() || typeof IntersectionObserver === 'undefined') return;
	if (node.getBoundingClientRect().top < innerHeight * 0.92) return; // already in view (or passed)
	node.style.setProperty('--d', `${step * 70}ms`);
	node.dataset.rv = '';
	const io = revealObserver();
	io.observe(node);
	return { destroy: () => io.unobserve(node) };
}

let liver: IntersectionObserver | undefined;
function liveObserver() {
	return (liver ??= new IntersectionObserver(
		(entries) => {
			for (const e of entries) (e.target as HTMLElement).dataset.live = e.isIntersecting ? 'on' : 'off';
		},
		{ rootMargin: '80px 0px' }
	));
}

/** Pause an illustration's looping animation while it is off screen. */
export function live(node: HTMLElement) {
	if (still() || typeof IntersectionObserver === 'undefined') return;
	node.dataset.live = 'off';
	const io = liveObserver();
	io.observe(node);
	return { destroy: () => io.unobserve(node) };
}

/** Glide to in-page links (#how, #faq…) and keep the address in step. */
export function anchors(node: HTMLElement) {
	function click(e: MouseEvent) {
		const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
		const id = a?.getAttribute('href')?.slice(1);
		const target = id ? document.getElementById(id) : null;
		if (!a || !target || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
		e.preventDefault();
		target.scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'start' });
		replaceState(`${location.pathname}#${id}`, {});
	}
	node.addEventListener('click', click);
	return { destroy: () => node.removeEventListener('click', click) };
}

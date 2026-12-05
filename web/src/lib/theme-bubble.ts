// No Svelte and no app imports, so the docs site can import this very file and animate the theme
// switch the same way. The `theming` classes are styled in app.css (and in the docs' custom.css).

export type Theme = 'dark' | 'light';

/** How long the theme bubble takes, both ways: one number so the two directions cannot drift apart. */
const BUBBLE_MS = 800;

/**
 * Switch light/dark with a circular bubble at the bottom-left corner: to light it grows from that
 * corner until it covers the page; to dark the light page shrinks back into that corner, leaving the
 * dark one. Both run the same BUBBLE_MS and the same curve (quick at first, then slowing down), so the
 * two directions feel alike (plain swap without View Transitions or with reduced motion).
 * `apply` does the actual change (set data-theme and remember it); it runs inside the transition.
 */
export function swapTheme(next: Theme, apply: () => void) {
	const root = document.documentElement;
	if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();

	const toLight = next === 'light';
	const at = `${0}px ${innerHeight}px`; // the bottom-left corner
	const r = Math.hypot(innerWidth, innerHeight);
	const past = Math.round(r * 0.015); // how far past the corner the shrinking bubble ends
	const beyond = `${-past}px ${innerHeight + past}px`;
	const kind = toLight ? 'theming-light' : 'theming-dark';
	root.classList.add('theming', kind);
	const vt = document.startViewTransition(apply);
	let bubble: Animation | undefined;
	vt.ready.then(() => {
		bubble = toLight
			? // the new (light) page grows out of the corner
				root.animate(
					{ clipPath: [`circle(0px at ${at})`, `circle(${r}px at ${at})`] },
					{ duration: BUBBLE_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', pseudoElement: '::view-transition-new(root)' }
				)
			: // the old (light) page shrinks back toward the corner, on the same timing as the other way.
				// Its centre is a little past the corner, off screen: the curve's slow ending (a small bright
				// dot creeping into the corner) then happens where it can't be seen, just as the growing
				// bubble's slow ending happens beyond the far corner.
				root.animate(
					{ clipPath: [`circle(${Math.hypot(innerWidth + past, innerHeight + past)}px at ${beyond})`, `circle(0px at ${beyond})`] },
					// it holds its last frame (fully shrunk): without that the light page is drawn whole again
					// for the frame between the end of the animation and the end of the transition
					{ duration: BUBBLE_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', pseudoElement: '::view-transition-old(root)', fill: 'forwards' }
				);
	});
	// a held last frame would stay on the page and clip the next transition's snapshot, so let it go
	vt.finished.finally(() => {
		bubble?.cancel();
		root.classList.remove('theming', kind);
	});
}

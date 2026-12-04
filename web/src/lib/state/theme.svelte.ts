export type Theme = 'dark' | 'light';

/** The theme app.html already applied before first paint. */
export const theme = $state({ current: (document.documentElement.dataset.theme as Theme) ?? 'dark' });

/** How long the theme bubble takes, both ways: one number so the two directions cannot drift apart. */
const BUBBLE_MS = 800;

/**
 * Switch light/dark with a circular bubble at the bottom-left corner: to light it grows from that
 * corner until it covers the page; to dark the light page shrinks back into that corner, leaving the
 * dark one. Both run the same BUBBLE_MS and the same curve (quick at first, then slowing down), so the
 * two directions feel alike (plain swap without View Transitions or with reduced motion).
 */
export function toggleTheme() {
	const next: Theme = theme.current === 'dark' ? 'light' : 'dark';
	const root = document.documentElement;
	const apply = () => {
		theme.current = next;
		root.dataset.theme = next;
		document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = next === 'light' ? '#eceff3' : '#0b0c0e';
		try {
			localStorage.setItem('theme', next);
		} catch {
			/* private mode: the choice just won't persist */
		}
	};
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
				)
	});
	// a held last frame would stay on the page and clip the next transition's snapshot, so let it go
	vt.finished.finally(() => {
		bubble?.cancel();
		root.classList.remove('theming', kind);
	});
}

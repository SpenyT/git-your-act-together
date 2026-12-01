export type Theme = 'dark' | 'light';

/** The theme app.html already applied before first paint. */
export const theme = $state({ current: (document.documentElement.dataset.theme as Theme) ?? 'dark' });

/**
 * Switch light/dark with a circular bubble at the bottom-left corner: to light it grows from that
 * corner until it covers the page; to dark it is the same bubble played backwards, the light page
 * shrinking into the corner and leaving the dark one (plain swap without View Transitions or with
 * reduced motion).
 */
export function toggleTheme() {
	const next: Theme = theme.current === 'dark' ? 'light' : 'dark';
	const root = document.documentElement;
	const apply = () => {
		theme.current = next;
		root.dataset.theme = next;
		document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = next === 'light' ? '#f6f7f9' : '#0b0c0e';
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
	const kind = toLight ? 'theming-light' : 'theming-dark';
	root.classList.add('theming', kind);
	const vt = document.startViewTransition(apply);
	vt.ready.then(() =>
		toLight
			? // the new (light) page grows out of the corner
				root.animate(
					{ clipPath: [`circle(0px at ${at})`, `circle(${r}px at ${at})`] },
					{ duration: 550, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', pseudoElement: '::view-transition-new(root)' }
				)
			: // the old (light) page shrinks back into it: the same bubble in reverse, so the easing is too
				root.animate(
					{ clipPath: [`circle(${r}px at ${at})`, `circle(0px at ${at})`] },
					{ duration: 550, easing: 'cubic-bezier(0.7, 0, 0.84, 0)', pseudoElement: '::view-transition-old(root)' }
				)
	);
	vt.finished.finally(() => root.classList.remove('theming', kind));
}

export type Theme = 'dark' | 'light';

/** The theme app.html already applied before first paint. */
export const theme = $state({ current: (document.documentElement.dataset.theme as Theme) ?? 'dark' });

/**
 * Switch light/dark with a circular reveal from a corner: to light it sweeps bottom-left to
 * top-right, to dark the reverse, top-right to bottom-left (plain swap without View Transitions
 * or with reduced motion).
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
	const x = toLight ? 0 : innerWidth;
	const y = toLight ? innerHeight : 0;
	const r = Math.hypot(innerWidth, innerHeight);
	root.classList.add('theming');
	const vt = document.startViewTransition(apply);
	vt.ready.then(() =>
		root.animate(
			{ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
			{ duration: 550, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', pseudoElement: '::view-transition-new(root)' }
		)
	);
	vt.finished.finally(() => root.classList.remove('theming'));
}

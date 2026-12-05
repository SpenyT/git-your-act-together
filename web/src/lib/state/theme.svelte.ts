import { shareTheme } from '#lib/account-cookie.js';
import { swapTheme, type Theme } from '#lib/theme-bubble.js';

export type { Theme };

/** The theme app.html already applied before first paint. */
export const theme = $state({ current: (document.documentElement.dataset.theme as Theme) ?? 'dark' });

/** Switch light/dark with the bubble (see theme-bubble.ts, shared with the docs site). */
export function toggleTheme() {
	const next: Theme = theme.current === 'dark' ? 'light' : 'dark';
	swapTheme(next, () => {
		theme.current = next;
		document.documentElement.dataset.theme = next;
		document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = next === 'light' ? '#eceff3' : '#0b0c0e';
		try {
			localStorage.setItem('theme', next);
		} catch {
			/* private mode: the choice just won't persist */
		}
		shareTheme(next); // the docs site picks the same theme
	});
}

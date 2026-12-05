/** Ink or white, whichever has more contrast on the given "#rrggbb" background. */
export function onColor(hex: string): string {
	const n = parseInt(hex.slice(1), 16);
	const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
		const c = v / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	return (lum + 0.05) / 0.0565 > 1.05 / (lum + 0.05) ? '#0b0c0e' : '#ffffff';
}

/**
 * Colours saved by earlier palettes, mapped onto Graphite project inks so old projects
 * stay readable on the dark ground (no data migration needed).
 */
const LEGACY: Record<string, string> = {
	'#6366f1': '#6e8bff',
	'#2340ff': '#6e8bff',
	'#ff2e93': '#f07ab0',
	'#121212': '#b18cff',
	'#a3b1c2': '#b18cff', // slate read as "other work" grey on the deadline runways
	'#00a37a': '#3cc8c8',
	'#7b3ff2': '#b18cff',
	'#0891b2': '#59b8f5',
	'#f5a300': '#d9c27a',
	'#a8461f': '#ff8a65'
};
export const projectColor = (hex: string) => LEGACY[hex.toLowerCase()] ?? hex;

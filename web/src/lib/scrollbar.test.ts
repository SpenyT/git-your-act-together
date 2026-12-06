import { describe, expect, it } from 'vitest';
const css = Object.values(
	import.meta.glob<string>('../app.css', { query: '?raw', import: 'default', eager: true })
)[0];

function lum(hex: string): number {
	const n = parseInt(hex.slice(1), 16);
	const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
		const s = c / 255;
		return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
	const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
};
const token = (block: string, name: string) =>
	new RegExp('--' + name + ':[ ]*(#[0-9a-f]{6})', 'i').exec(block)![1];

// :root[data-theme='light'] block vs the dark :root block
const [dark, light] = [css.split(":root[data-theme='light']")[0], css.split(":root[data-theme='light']")[1]];

describe('scrollbar', () => {
	for (const [theme, block] of [['dark', dark], ['light', light]] as const) {
		it(`${theme}: the thumb holds 3:1 on the page, panels and raised surfaces (WCAG 1.4.11)`, () => {
			const thumb = token(block, 'scroll-thumb');
			for (const surface of ['bg', 'surface', 'raised']) {
				expect(ratio(thumb, token(block, surface))).toBeGreaterThanOrEqual(3);
			}
		});
	}

	it('sets scrollbar-color only for Firefox: in Chrome and Edge it switches the arrow-free rules off', () => {
		const outside = css.replace(/@supports not selector\(::-webkit-scrollbar\)\s*\{[\s\S]*?\n\}/, '');
		expect(outside).not.toMatch(/scrollbar-(color|width)\s*:\s*(?!none)/);
		expect(css).toMatch(/::-webkit-scrollbar-button\s*\{\s*display:\s*none/);
	});

	it('leaves forced-colours users the system scrollbar', () => {
		expect(css).toMatch(/@media \(forced-colors: none\)\s*\{\s*::-webkit-scrollbar/);
	});
});

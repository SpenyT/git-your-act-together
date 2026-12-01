import { expect, test } from 'vitest';
import { segments } from './commit.js';

test('underline runs: worst level wins, hints stay plain, text is preserved', () => {
	const diags = [
		{ level: 'warning' as const, start: 0, end: 5 },
		{ level: 'error' as const, start: 3, end: 8 },
		{ level: 'hint' as const, start: 8, end: 10 }
	];
	const runs = segments('git commit', diags);
	expect(runs).toEqual([
		{ text: 'git', level: 'warning' },
		{ text: ' comm', level: 'error' },
		{ text: 'it', level: null }
	]);
	expect(runs.map((r) => r.text).join('')).toBe('git commit');
	expect(segments('', diags)).toEqual([]);
	expect(segments('ok', [])).toEqual([{ text: 'ok', level: null }]);
	// spans past the end are clipped
	expect(segments('ab', [{ level: 'error', start: 1, end: 99 }])).toEqual([
		{ text: 'a', level: null },
		{ text: 'b', level: 'error' }
	]);
});

import { expect, test } from 'vitest';

// Source files hold no raw invisible characters (BOM, zero-width, non-breaking space...). Write
// them visibly instead:   in JSON and strings, &nbsp; in markup.
const INVISIBLE = /[ ­​-‏⁠   ﻿]/;

const sources = import.meta.glob(
	['/src/**/*.{ts,svelte,css,html}', '/messages/*.{json,md}', '!/src/lib/paraglide/**', '!/src/lib/engine/pkg/**'],
	{ query: '?raw', import: 'default', eager: true }
) as Record<string, string>;

test('no raw invisible characters in source', () => {
	expect(Object.keys(sources).length).toBeGreaterThan(50);
	expect(Object.keys(sources).filter((p) => INVISIBLE.test(sources[p]))).toEqual([]);
});

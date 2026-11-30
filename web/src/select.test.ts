import { expect, test } from 'vitest';

// The native <select> opens an unstyled list the page can't theme. Use components/Select.svelte.
const pages = import.meta.glob(['/src/**/*.svelte', '!/src/lib/components/Select.svelte'], {
	query: '?raw',
	import: 'default',
	eager: true
}) as Record<string, string>;

test('no native <select> outside the Select component', () => {
	expect(Object.keys(pages).length).toBeGreaterThan(30);
	expect(Object.keys(pages).filter((p) => /<select[\s>]/.test(pages[p]))).toEqual([]);
});

import { expect, test } from 'vitest';

// Chrome flags form fields with neither id nor name (breaks autofill). Scoped to the board;
// the other pages still have some.
const files = import.meta.glob(
	['./components/TicketPanel.svelte', './components/TicketCard.svelte', '../routes/(app)/board/+page.svelte'],
	{ query: '?raw', import: 'default', eager: true }
) as Record<string, string>;

// A tag runs to the first `>` outside a {...} expression.
function tags(src: string): string[] {
	const out: string[] = [];
	const re = /<(input|select|textarea)\b/g;
	for (let m; (m = re.exec(src)); ) {
		let depth = 0;
		let i = m.index;
		for (; i < src.length; i++) {
			const c = src[i];
			if (c === '{') depth++;
			else if (c === '}') depth--;
			else if (c === '>' && depth === 0) break;
		}
		out.push(src.slice(m.index, i + 1));
	}
	return out;
}

const named = /\s(name|id)=|\{(name|id)\}|\{\.\.\./;

test('board form fields all have an id or name', () => {
	expect(Object.keys(files)).toHaveLength(3);
	const offenders = Object.entries(files).flatMap(([f, src]) =>
		tags(src)
			.filter((t) => !named.test(t))
			.map((t) => `${f}: ${t.replace(/\s+/g, ' ').slice(0, 100)}`)
	);
	expect(offenders).toEqual([]);
});

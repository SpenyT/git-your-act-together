import { describe, expect, it } from 'vitest';
import { TITLES } from '../../../supabase/functions/mcp/meta.ts';

// The connector directory wants a title on every tool, and the hints must be right. The tools are
// registered in Deno code that this suite can't run, so read their names from the source.
const sources = import.meta.glob<string>('../../../supabase/functions/mcp/{tools,write-tools}.ts', { query: '?raw', import: 'default', eager: true });
const source = Object.values(sources).join('\n').replace(/\r/g, ''); // Windows checkouts have CRLF
const names = [...source.matchAll(/\btool\(\s*'([a-z_]+)'/g)].map((m) => m[1]);

describe('assistant tools', () => {
	it('finds the tools', () => expect(names.length).toBeGreaterThanOrEqual(12));
	it('each has a title, and no title is left over', () => {
		expect(names.filter((n) => !TITLES[n])).toEqual([]);
		expect(Object.keys(TITLES).filter((n) => !names.includes(n))).toEqual([]);
	});
	it('only the tools that add rows are marked as not destructive', () => {
		const blocks = source.split(/\n\ttool\(\n/).slice(1); // one per tool: name first, options (write / rewrite) last
		const adds = blocks.filter((b) => /\n\t\twrite\n\t\);/.test(b)).map((b) => b.match(/'([a-z_]+)'/)![1]);
		expect(adds.sort()).toEqual(['add_items', 'log_work']);
	});
});

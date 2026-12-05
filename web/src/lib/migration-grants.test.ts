import { describe, expect, it } from 'vitest';

// A hosted Supabase project does not hand a new table to the API roles by itself (a local database does, which
// is why tests pass without this): a table whose migration never grants SELECT to `authenticated` answers 403
// and the app cannot load. So every table made since the gate migration must say who may read it.
const migrations = import.meta.glob<string>('../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const files = Object.keys(migrations).sort(); // names start with the timestamp, so this is migration order
const GATE = files.find((f) => f.includes('_mcp_gate'))!;

describe('table grants', () => {
	it('every table made after the gate migration is readable by signed-in users', () => {
		const all = files.map((f) => migrations[f]).join('\n');
		const granted = new Set<string>();
		for (const m of all.matchAll(/grant\s+([^;]*?)\s+on\s+([^;]*?)\s+to\s+authenticated/gi)) {
			if (!/\b(select|all)\b/i.test(m[1])) continue; // a column-level `update (a, b)` does not make a table readable
			for (const t of m[2].split(',')) granted.add(t.trim().replace(/^(?:table\s+)?(?:public\.)?/i, ''));
		}
		const made = files.filter((f) => f > GATE).flatMap((f) => [...migrations[f].matchAll(/create table (?:if not exists )?(?!private\.)(?:public\.)?(\w+)/gi)].map((m) => m[1]));
		expect(GATE).toBeTruthy();
		expect(made.filter((t) => !granted.has(t))).toEqual([]);
	});
});

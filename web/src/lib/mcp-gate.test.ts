import { describe, expect, it } from 'vitest';

// An assistant's OAuth token is a user session with a client_id claim; the `agent_gate` policy is what
// stops it using the database API directly. A table made after the gate migration has no such policy
// unless its migration says `select private.gate('table')`, so a new table must not ship without it.
const migrations = import.meta.glob<string>('../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const files = Object.keys(migrations).sort(); // names start with the timestamp, so this is migration order
const GATE = files.find((f) => f.includes('_mcp_gate'))!;

describe('assistant gate', () => {
	it('covers every table made after the gate migration', () => {
		const all = files.map((f) => migrations[f]).join('\n');
		const gated = new Set([...all.matchAll(/private\.gate\('(?:public\.)?(\w+)'\)/g)].map((m) => m[1]));
		const made = files.filter((f) => f > GATE).flatMap((f) => [...migrations[f].matchAll(/create table (?:if not exists )?(?!private\.)(?:public\.)?(\w+)/gi)].map((m) => m[1]));
		expect(GATE).toBeTruthy();
		expect(made.filter((t) => !gated.has(t))).toEqual([]);
	});
});

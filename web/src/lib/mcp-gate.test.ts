import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// An assistant's OAuth token is a user session with a client_id claim; the `agent_gate` policy is what
// stops it using the database API directly. A table made after the gate migration has no such policy
// unless its migration says `select private.gate('table')`, so a new table must not ship without it.
const dir = new URL('../../../supabase/migrations/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
const GATE = files.find((f) => f.includes('_mcp_gate'))!;

describe('assistant gate', () => {
	it('covers every table made after the gate migration', () => {
		const all = files.map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
		const gated = new Set([...all.matchAll(/private\.gate\('(?:public\.)?(\w+)'\)/g)].map((m) => m[1]));
		const later = files.filter((f) => f > GATE);
		const made = later.flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/create table (?:if not exists )?(?!private\.)(?:public\.)?(\w+)/gi)].map((m) => m[1]));
		expect(made.filter((t) => !gated.has(t))).toEqual([]);
	});
});

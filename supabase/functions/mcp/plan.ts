// Loads a user's rows and computes their plan with the same code as the app: buildSnapshot,
// buildPlanInput and the Rust engine (whose workspace owns every rule about the shape of the work),
// all copied into ./vendor by `npm run vendor:mcp` (web/scripts/vendor-mcp.mjs).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { initSync, Workspace } from './vendor/engine.js';
import { WASM_BASE64 } from './vendor/engine-wasm.ts';
import { buildPlanInput, buildSnapshot } from './vendor/plan-input.ts';
import { paged } from './vendor/paged.ts';

// deno-lint-ignore no-explicit-any
export type Row = Record<string, any>;

export interface Plan {
	days: { date: string; capacity: number; used: number; chunks: { item_id: string; minutes: number; pinned: boolean }[] }[];
	overloaded: { item_id: string; minutes: number; reason: 'capacity' | 'waiting' }[];
	cyclic: string[];
	/** Waits on open work with no due date: the planner can't order around them. */
	unplanned_waits: { item_id: string; waits_on: string }[];
}

interface Load {
	est: number;
	logged: number;
	remaining: number;
	open: number;
}

/** The engine's totals, each minute counted once (see engine/src/workspace.rs). */
export interface Facts {
	items: Record<string, Load & { depth: number; exam: boolean; labels: string[]; root_project: string | null }>;
	projects: Record<string, Load>;
	project_labels: Record<string, string[]>;
	/** Archived items and projects: archived themselves or inside something archived. */
	archived: string[];
}

export interface Data {
	projects: Row[];
	items: Row[];
	logs: Row[];
	availability: Row[];
	overrides: Row[];
	pins: Row[];
	deps: Row[];
	skips: Row[];
	labels: Row[];
	itemLabels: Row[];
	projectLabels: Row[];
	busyByDate: Record<string, number>;
}

// Deno runs in UTC, but a user's days are in their own zone: these format a moment as the
// calendar day (or time) it falls on there.
const fmt = (tz: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', ...o });
export const dayIn = (tz: string) => {
	const f = fmt(tz, { year: 'numeric', month: '2-digit', day: '2-digit' });
	return (d: Date | string = new Date()) => f.format(new Date(d));
};
export const timeIn = (tz: string) => {
	const f = fmt(tz, { hour: '2-digit', minute: '2-digit' });
	return (d: Date | string) => f.format(new Date(d));
};
export const validZone = (tz: unknown): tz is string => {
	try {
		return typeof tz === 'string' && !!new Intl.DateTimeFormat('en-CA', { timeZone: tz });
	} catch {
		return false;
	}
};

let started = false;
/** Starts the engine once per isolate. */
function engine() {
	if (started) return;
	initSync({ module: Uint8Array.from(atob(WASM_BASE64), (c) => c.charCodeAt(0)) });
	started = true;
}

/** All of the user's planning rows (RLS limits every query to them). */
export async function loadData(db: SupabaseClient, decrypt: (table: 'projects' | 'items' | 'labels', row: Row) => Promise<Row> = (_t, r) => Promise.resolve(r)): Promise<Data> {
	// The server answers at most 1000 rows a request: the tables that grow are read in batches, ordered so batches don't
	// overlap (as the app does, data.svelte.ts `every`).
	const ORDER: Record<string, string[]> = { projects: ['id'], items: ['id'], logs: ['id'], deps: ['id'], item_labels: ['item_id', 'label_id'] };
	const q = (t: string) =>
		ORDER[t]
			? paged((from, to, count) => {
					let x = db.from(t).select('*', count ? { count: 'exact' } : undefined);
					for (const o of ORDER[t]) x = x.order(o);
					return x.range(from, to);
				})
			: db.from(t).select('*');
	const res = await Promise.all(['projects', 'items', 'logs', 'availability', 'day_overrides', 'pins', 'deps', 'skips', 'calendars', 'busy_blocks', 'labels', 'item_labels', 'project_labels'].map(q));
	const failed = res.find((r) => r.error);
	if (failed?.error) throw new Error(failed.error.message);
	const [rawProjects, rawItems, logs, availability, overrides, pins, deps, skips, calendars, blocks, rawLabels, itemLabels, projectLabels] = res.map((r) => (r.data ?? []) as Row[]);
	// text columns come back as ciphertext for an end-to-end encrypted account; `decrypt` opens them
	const [projects, items, labels] = await Promise.all([
		Promise.all(rawProjects.map((r) => decrypt('projects', r))),
		Promise.all(rawItems.map((r) => decrypt('items', r))),
		Promise.all(rawLabels.map((r) => decrypt('labels', r)))
	]);
	// busy minutes per day across enabled calendars, capped at a whole day (as data.svelte.ts)
	const on = new Set(calendars.filter((c) => c.enabled).map((c) => c.id));
	const busyByDate: Record<string, number> = {};
	for (const b of blocks) if (on.has(b.calendar_id)) busyByDate[b.date] = Math.min(1440, (busyByDate[b.date] ?? 0) + b.minutes);
	return { projects, items, logs, availability, overrides, pins, deps, skips, labels, itemLabels, projectLabels, busyByDate };
}

/** Why one of these waits ([waiter, what it waits on], item or project ids) breaks a rule in `data`, as the rule code; null if none does. */
export function waitRefusal(data: Data, tz: string, pairs: [string, string][]): string | null {
	engine();
	const ws = new Workspace(JSON.stringify(buildSnapshot(data as unknown as Parameters<typeof buildSnapshot>[0], dayIn(tz))));
	try {
		for (const [a, b] of pairs) {
			const code = ws.can_wait(a, b);
			if (code) return code;
		}
		return null;
	} finally {
		ws.free();
	}
}

/** The plan and the totals, from one workspace. */
export function computePlan(data: Data, today: string, tz: string): { plan: Plan; facts: Facts } {
	engine();
	// the rows are loose records here (any column); the app's types check the shapes these read
	const ws = new Workspace(JSON.stringify(buildSnapshot(data as unknown as Parameters<typeof buildSnapshot>[0], dayIn(tz))));
	try {
		return { plan: JSON.parse(ws.plan(JSON.stringify(buildPlanInput(data as unknown as Parameters<typeof buildPlanInput>[0], today)))), facts: JSON.parse(ws.rollup()) };
	} finally {
		ws.free();
	}
}

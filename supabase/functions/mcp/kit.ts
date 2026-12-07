// What every tool shares: registering it (errors become readable tool errors), loading the user's
// rows and plan once per request, refusing encrypted accounts, naming items in answers, and
// writing the change log. tools.ts has the read tools, write-tools.ts the ones that change data.
import type { McpServer } from 'npm:@modelcontextprotocol/sdk@1.32.2/server/mcp.js';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { computePlan, dayIn, loadData, timeIn, type Data, type Facts, type Plan, type Row } from './plan.ts';
import { openRow, sealRow, type Table } from './vendor/vault.ts';
import { TITLES } from './meta.ts';

export interface Ctx {
	db: SupabaseClient;
	userId: string;
	/** IANA zone the user's days are in. */
	tz: string;
	/** The assistant's name as the user saw it on the consent page, for the change log. */
	via: string | null;
	/** The user's data key, if they chose to share it with this assistant (end-to-end encrypted accounts only). */
	key: CryptoKey | null;
}

/** Thrown for things the assistant should be told plainly (not a crash). */
export class ToolError extends Error {}

const sha1 = async (text: string) =>
	[...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** What an item or project is called in answers. */
export const labeller = ({ projects, items }: Data) => {
	const project = new Map(projects.map((c) => [c.id, c]));
	const item = new Map(items.map((i) => [i.id, i]));
	return (id: string) => {
		const i = item.get(id) as Row | undefined;
		return { item_id: id, title: i?.title ?? null, project: project.get(i?.project_id)?.code ?? null };
	};
};

/** The ground rules the engine and the database keep (supabase/migrations/20261218000000_rules.sql, 20261220000000_deps.sql), by the code they refuse with. */
const RULES: Record<string, string> = {
	tree_cycle: 'That would put something inside itself or inside something it contains.',
	too_deep: 'Items and projects nest at most three levels deep.',
	self_ref: 'Nothing can wait on itself.',
	own_tree: 'Nothing can wait on what it is inside (its parent item, its project) or on what is inside it.',
	dep_cycle: 'That wait would close a loop: what it would wait on already waits on it, directly or through a project.'
};

/** A refusal, by its rule code, as a tool error in plain words. */
export const refused = (code: string) => new ToolError(RULES[code] ?? `Could not save: ${code}`);

/** Turns a failed write into a tool error that says what the database objected to. */
export function must(r: { error: { message: string } | null }) {
	if (r.error) throw refused(r.error.message);
}

export type Kit = ReturnType<typeof makeKit>;

export function makeKit(server: McpServer, ctx: Ctx) {
	const day = dayIn(ctx.tz);
	const time = timeIn(ctx.tz);
	const today = day();

	// End-to-end encryption: with it on, text is only readable here if the user shared their key
	// with this assistant when they connected it. Without it, nothing is read or written.
	let sealing: CryptoKey | null = null;
	let checked: Promise<void> | undefined;
	const guard = () =>
		(checked ??= (async () => {
			const vault = await ctx.db.from('vault').select('wrapped_by_passphrase').maybeSingle();
			if (!vault.data?.wrapped_by_passphrase) return;
			if (!ctx.key)
				throw new ToolError('This account uses end-to-end encryption, and the user did not let this assistant read it. Ask them to disconnect and connect again, and allow access to encrypted text on the consent page.');
			sealing = ctx.key;
		})());
	/** A row as it is stored: with encryption on, its text columns are sealed (as the app does). */
	const out = <T extends object>(table: Table, row: T): Promise<T> | T => (sealing ? sealRow(sealing, ctx.userId, table, row) : row);
	const readable = (table: Table, row: Row): Promise<Row> => (sealing ? openRow(sealing, ctx.userId, table, row) : Promise.resolve(row));

	let cached: Promise<{ data: Data; plan: Plan; facts: Facts }> | undefined;
	/** The user's rows, plan and totals, loaded once per request (call invalidate() after a write). */
	const load = () =>
		(cached ??= (async () => {
			await guard();
			const data = await loadData(ctx.db, readable);
			return { data, ...computePlan(data, today, ctx.tz) };
		})());
	const invalidate = () => (cached = undefined);

	/** Registers a tool whose result is sent as JSON. Writes say so, so clients can ask the user first. */
	function tool<S extends z.ZodRawShape>(
		name: string,
		description: string,
		shape: S,
		run: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>,
		opts: { write?: boolean; idempotent?: boolean; adds?: boolean } = {}
	) {
		// a tool that only adds rows is not destructive; one that changes values already saved is
		const annotations = opts.write ? { readOnlyHint: false, destructiveHint: !opts.adds, idempotentHint: !!opts.idempotent } : { readOnlyHint: true };
		server.registerTool(name, { title: TITLES[name] ?? name, description, inputSchema: shape, annotations }, async (args: z.infer<z.ZodObject<S>>) => {
			try {
				return { content: [{ type: 'text' as const, text: JSON.stringify(await run(args)) }] };
			} catch (e) {
				if (!(e instanceof ToolError)) console.error('mcp tool failed:', name, e instanceof Error ? e.message : e);
				return { isError: true, content: [{ type: 'text' as const, text: e instanceof ToolError ? e.message : 'Something went wrong. Try again.' }] };
			}
		});
	}

	/** Records a change in the user's commit log, like the app does, marked as coming from the assistant. */
	async function commit(message: string, itemId: string | null = null) {
		const latest = await ctx.db.from('commits').select('hash').order('at', { ascending: false }).limit(1).maybeSingle();
		const parent: string | null = latest.data?.hash ?? null;
		const text = (ctx.via ? `${message} (via ${ctx.via})` : message).slice(0, 300);
		const at = new Date().toISOString();
		// with encryption on, a random salt keeps the hash from confirming a guessed message (as the app does)
		const hash = await sha1(`${parent ?? ''}\n${text}\n${at}${sealing ? `\n${crypto.randomUUID()}` : ''}`);
		// the log is a courtesy: a change that saved must not fail because its log line didn't
		const r = await ctx.db.from('commits').insert(await out('commits', { hash, parent_hash: parent, message: text, item_id: itemId, at }));
		if (r.error) console.error('mcp commit log failed:', r.error.code);
	}

	/** After a write: what no longer fits before its deadline, so the assistant can tell the user at once. */
	async function status() {
		invalidate();
		const { data, plan } = await load();
		const name = labeller(data);
		const d = plan.days.find((x) => x.date === today);
		return {
			overloaded: plan.overloaded.map((o) => ({ ...name(o.item_id), short_by_minutes: o.minutes, reason: o.reason })),
			planned_today_minutes: d?.used ?? 0
		};
	}

	return { ctx, day, time, today, guard, load, invalidate, tool, commit, status, out, readable };
}

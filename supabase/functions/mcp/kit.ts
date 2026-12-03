// What every tool shares: registering it (errors become readable tool errors), loading the user's
// rows and plan once per request, refusing encrypted accounts, naming items in answers, and
// writing the change log. tools.ts has the read tools, write-tools.ts the ones that change data.
import type { McpServer } from 'npm:@modelcontextprotocol/sdk@1.32.2/server/mcp.js';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { computePlan, dayIn, loadData, timeIn, type Data, type Plan, type Row } from './plan.ts';

export interface Ctx {
	db: SupabaseClient;
	userId: string;
	/** IANA zone the user's days are in. */
	tz: string;
	/** The assistant's name as the user saw it on the consent page, for the change log. */
	via: string | null;
}

/** Thrown for things the assistant should be told plainly (not a crash). */
export class ToolError extends Error {}

const sha1 = async (text: string) =>
	[...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** What an item or course is called in answers. */
export const labeller = ({ courses, items }: Data) => {
	const course = new Map(courses.map((c) => [c.id, c]));
	const item = new Map(items.map((i) => [i.id, i]));
	return (id: string) => {
		const i = item.get(id) as Row | undefined;
		return { item_id: id, title: i?.title ?? null, course: course.get(i?.course_id)?.code ?? null };
	};
};

/** Turns a failed write into a tool error that says what the database objected to. */
export function must(r: { error: { message: string } | null }) {
	if (r.error) throw new ToolError(`Could not save: ${r.error.message}`);
}

export type Kit = ReturnType<typeof makeKit>;

export function makeKit(server: McpServer, ctx: Ctx) {
	const day = dayIn(ctx.tz);
	const time = timeIn(ctx.tz);
	const today = day();

	// ponytail: end-to-end encrypted accounts are refused until the key handoff exists
	let checked: Promise<void> | undefined;
	const guard = () =>
		(checked ??= (async () => {
			const vault = await ctx.db.from('vault').select('wrapped_by_passphrase').maybeSingle();
			if (vault.data?.wrapped_by_passphrase)
				throw new ToolError('This account uses end-to-end encryption, which assistants cannot read or write yet. Ask the user to turn it off in Settings to use this connector.');
		})());

	let cached: Promise<{ data: Data; plan: Plan }> | undefined;
	/** The user's rows and plan, loaded once per request (call invalidate() after a write). */
	const load = () =>
		(cached ??= (async () => {
			await guard();
			const data = await loadData(ctx.db);
			return { data, plan: computePlan(data, today, ctx.tz) };
		})());
	const invalidate = () => (cached = undefined);

	/** Registers a tool whose result is sent as JSON. Writes say so, so clients can ask the user first. */
	function tool<S extends z.ZodRawShape>(
		name: string,
		description: string,
		shape: S,
		run: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>,
		opts: { write?: boolean; idempotent?: boolean } = {}
	) {
		const annotations = opts.write ? { readOnlyHint: false, destructiveHint: false, idempotentHint: !!opts.idempotent } : { readOnlyHint: true };
		server.registerTool(name, { description, inputSchema: shape, annotations }, async (args: z.infer<z.ZodObject<S>>) => {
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
		// the log is a courtesy: a change that saved must not fail because its log line didn't
		const r = await ctx.db.from('commits').insert({ hash: await sha1(`${parent ?? ''}\n${text}\n${at}`), parent_hash: parent, message: text, item_id: itemId, at });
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

	return { ctx, day, time, today, guard, load, invalidate, tool, commit, status };
}

// The tools an assistant can call. To add one: another `tool(...)` call below. It gets the
// request's context (the user's database client, their zone), RLS limits every query to their
// own rows, and a thrown Error comes back to the assistant as a readable tool error.
import type { McpServer } from 'npm:@modelcontextprotocol/sdk@1.32.2/server/mcp.js';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { computePlan, dayIn, loadData, timeIn, type Data, type Plan, type Row } from './plan.ts';

export interface Ctx {
	db: SupabaseClient;
	/** IANA zone the user's days are in. */
	tz: string;
}

/** Thrown for things the assistant should be told plainly (not a crash). */
class ToolError extends Error {}

export function registerTools(server: McpServer, ctx: Ctx) {
	const today = dayIn(ctx.tz)();
	const time = timeIn(ctx.tz);
	const day = dayIn(ctx.tz);
	let cached: Promise<{ data: Data; plan: Plan }> | undefined;

	/** The user's rows and plan, loaded once per request. */
	const load = () =>
		(cached ??= (async () => {
			// ponytail: end-to-end encrypted accounts are refused until the key handoff exists
			const vault = await ctx.db.from('vault').select('wrapped_by_passphrase').maybeSingle();
			if (vault.data?.wrapped_by_passphrase)
				throw new ToolError('This account uses end-to-end encryption, which assistants cannot read yet. Ask the user to turn it off in Settings to use this connector.');
			const data = await loadData(ctx.db);
			return { data, plan: computePlan(data, today, ctx.tz) };
		})());

	/** Registers a read-only tool whose result is sent as JSON. */
	function tool<S extends z.ZodRawShape>(name: string, description: string, shape: S, run: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>) {
		server.registerTool(name, { description, inputSchema: shape, annotations: { readOnlyHint: true } }, async (args: z.infer<z.ZodObject<S>>) => {
			try {
				return { content: [{ type: 'text' as const, text: JSON.stringify(await run(args)) }] };
			} catch (e) {
				if (!(e instanceof ToolError)) console.error('mcp tool failed:', name, e instanceof Error ? e.message : e);
				return { isError: true, content: [{ type: 'text' as const, text: e instanceof ToolError ? e.message : 'Something went wrong reading your plan. Try again.' }] };
			}
		});
	}

	// What an item or course is called in answers.
	const label = ({ courses, items }: Data) => {
		const course = new Map(courses.map((c) => [c.id, c]));
		const item = new Map(items.map((i) => [i.id, i]));
		return (id: string) => {
			const i = item.get(id) as Row | undefined;
			return { item_id: id, title: i?.title ?? null, course: course.get(i?.course_id)?.code ?? null };
		};
	};

	tool(
		'get_today',
		"What the user should work on today: the planned sessions with minutes, the time left in today's budget, what they already logged today, anything that no longer fits, and overdue items. Dates are in the user's own time zone.",
		{},
		async () => {
			const { data, plan } = await load();
			const name = label(data);
			const d = plan.days.find((x) => x.date === today);
			const doneToday = new Map<string, number>();
			for (const l of data.logs) if (l.date === today) doneToday.set(l.item_id, (doneToday.get(l.item_id) ?? 0) + l.minutes);
			return {
				today,
				time_zone: ctx.tz,
				planned: (d?.chunks ?? []).map((c) => ({ ...name(c.item_id), minutes: c.minutes, pinned: c.pinned })),
				planned_minutes: d?.used ?? 0,
				minutes_still_available_today: Math.max(0, (d?.capacity ?? 0) - (d?.used ?? 0)),
				done_today: [...doneToday].map(([id, minutes]) => ({ ...name(id), minutes })),
				overloaded: plan.overloaded.map((o) => ({ ...name(o.item_id), short_by_minutes: o.minutes, reason: o.reason })),
				overdue: data.items.filter((i) => !i.done_at && day(i.due_at) < today).map((i) => ({ ...name(i.id), due: day(i.due_at) }))
			};
		}
	);

	tool(
		'get_plan',
		'The day-by-day plan ahead: for each day the budget, the minutes planned and the sessions, plus items that cannot fit before their deadline and items that wait on each other in a loop.',
		{ days: z.number().int().min(1).max(60).default(14).describe('How many days to show, starting today.') },
		async ({ days }) => {
			const { data, plan } = await load();
			const name = label(data);
			return {
				today,
				time_zone: ctx.tz,
				days: plan.days.filter((d) => d.date >= today).slice(0, days).map((d) => ({ date: d.date, budget_minutes: d.capacity, planned_minutes: d.used, sessions: d.chunks.map((c) => ({ ...name(c.item_id), minutes: c.minutes, pinned: c.pinned })) })),
				overloaded: plan.overloaded.map((o) => ({ ...name(o.item_id), short_by_minutes: o.minutes, reason: o.reason })),
				waiting_in_a_loop: plan.cyclic.map((id) => name(id))
			};
		}
	);

	tool(
		'list_items',
		"The user's courses and their items (exams, assignments, readings, projects), with deadline, estimate, minutes logged and remaining, and what each waits on.",
		{ include_done: z.boolean().default(false).describe('Also list finished items.') },
		async ({ include_done }) => {
			const { data } = await load();
			const logged = new Map<string, number>();
			for (const l of data.logs) logged.set(l.item_id, (logged.get(l.item_id) ?? 0) + l.minutes);
			return {
				time_zone: ctx.tz,
				courses: data.courses.map((c) => ({ id: c.id, code: c.code, name: c.name, archived: c.archived })),
				items: data.items
					.filter((i) => include_done || !i.done_at)
					.sort((a, b) => a.due_at.localeCompare(b.due_at))
					.map((i) => ({
						id: i.id,
						course_id: i.course_id,
						parent_id: i.parent_id,
						kind: i.kind,
						title: i.title,
						notes: i.notes,
						due: `${day(i.due_at)} ${time(i.due_at)}`,
						estimate_minutes: i.est_minutes,
						logged_minutes: logged.get(i.id) ?? 0,
						remaining_minutes: Math.max(0, i.est_minutes - (logged.get(i.id) ?? 0)),
						difficulty: i.difficulty,
						done: !!i.done_at,
						waits_on: data.deps.filter((d) => d.item_id === i.id).map((d) => d.depends_on)
					}))
			};
		}
	);
}

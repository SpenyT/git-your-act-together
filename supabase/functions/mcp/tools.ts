// The tools an assistant can call. To add one: another `tool(...)` call. It gets the request's
// context (the user's database client, their zone), RLS limits every query to their own rows,
// and a thrown ToolError comes back to the assistant as a readable message.
// Read tools are here; the ones that change data are in write-tools.ts.
import type { McpServer } from 'npm:@modelcontextprotocol/sdk@1.32.2/server/mcp.js';
import { z } from 'npm:zod@3';
import { type Ctx, labeller, makeKit, must } from './kit.ts';
import { describeLayouts, registerWriteTools } from './write-tools.ts';

export type { Ctx } from './kit.ts';

export function registerTools(server: McpServer, ctx: Ctx) {
	const kit = makeKit(server, ctx);
	const { tool, load, today, day, time } = kit;

	tool(
		'get_today',
		"What the user should work on today: the planned sessions with minutes, the time left in today's budget, what they already logged today, anything that no longer fits, and overdue items. Dates are in the user's own time zone.",
		{},
		async () => {
			const { data, plan } = await load();
			const name = labeller(data);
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
				overdue: data.items.filter((i) => !i.done_at && i.due_at && day(i.due_at) < today).map((i) => ({ ...name(i.id), due: day(i.due_at) }))
			};
		}
	);

	tool(
		'get_plan',
		'The day-by-day plan ahead: for each day the budget, the minutes planned and the sessions, plus items that cannot fit before their deadline and items that wait on each other in a loop.',
		{ days: z.number().int().min(1).max(60).default(14).describe('How many days to show, starting today.') },
		async ({ days }) => {
			const { data, plan } = await load();
			const name = labeller(data);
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
		"The user's projects and their items (exams, assignments, readings, projects), with deadline, estimate, minutes logged and remaining, and what each item and project waits on (item or project ids; waiting on a project means on all its unfinished work, and a project's waits hold back every item in it).",
		{
			include_done: z.boolean().default(false).describe('Also list finished items.'),
			include_archived: z.boolean().default(false).describe('Also list archived projects and items (put away: out of the plan and the app).')
		},
		async ({ include_done, include_archived }) => {
			const { data, facts } = await load();
			const archived = new Set(facts.archived);
			const shown = (id: string) => include_archived || !archived.has(id);
			// a built-in label by its key (exam, reading …), the user's own by its name
			const names = new Map<string, string>(data.labels.map((l) => [l.id, l.key ?? l.name]));
			const labelOf = (id: string) => names.get(id) ?? '';
			// item and project ids: what this item or project waits on
			const waitsOf = (id: string) => data.deps.filter((d) => (d.item_id ?? d.project_id) === id).map((d) => d.on_item ?? d.on_project);
			return {
				time_zone: ctx.tz,
				projects: data.projects
					.filter((c) => shown(c.id))
					.map((c) => ({ id: c.id, parent_id: c.parent_id, code: c.code, name: c.name, color: c.color, note: c.note, archived: archived.has(c.id), waits_on: waitsOf(c.id) })),
				items: data.items
					.filter((i) => (include_done || !i.done_at) && shown(i.id))
					.sort((a, b) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9'))
					.map((i) => ({
						id: i.id,
						project_id: i.project_id,
						parent_id: i.parent_id,
						title: i.title,
						notes: i.notes,
						due: i.due_at ? `${day(i.due_at)} ${time(i.due_at)}` : null, // null: a backlog ticket, not in the plan
						status: i.status,
						priority: i.priority,
						// every label that applies: its own, then those reaching down from its parents and project
						labels: (facts.items[i.id]?.labels ?? []).map(labelOf),
						// with what's inside it: a parent's are its sub-items' totals
						estimate_minutes: facts.items[i.id]?.est ?? i.est_minutes,
						logged_minutes: facts.items[i.id]?.logged ?? 0,
						remaining_minutes: facts.items[i.id]?.remaining ?? 0,
						difficulty: i.difficulty,
						done: !!i.done_at,
						archived: archived.has(i.id),
						waits_on: waitsOf(i.id)
					}))
			};
		}
	);

	tool(
		'get_settings',
		"The user's planning settings: working minutes for each weekday, one-off day changes from today on, the study timer method, imported calendars (which can be turned on or off to subtract their busy time), and how the cards of the Today page are arranged on desktop and on phone, with each card's size limits.",
		{},
		async () => {
			await kit.guard();
			const q = await Promise.all([
				ctx.db.from('availability').select('weekday, minutes'),
				ctx.db.from('day_overrides').select('date, minutes').gte('date', today).order('date'),
				ctx.db.from('study').select('focus_min, short_min, long_min, long_every, count_up, sound').maybeSingle(),
				ctx.db.from('calendars').select('id, name, enabled').order('created_at'), // never the address: it is a secret
				ctx.db.from('layouts').select('desktop, phone').maybeSingle()
			]);
			for (const r of q) must(r);
			const hours = new Map((q[0].data ?? []).map((a) => [a.weekday as number, a.minutes as number]));
			return {
				time_zone: ctx.tz,
				// a weekday the user never set counts as 120
				weekday_minutes: Object.fromEntries(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((n, i) => [n, hours.get(i) ?? 120])),
				day_changes: q[1].data ?? [],
				study_timer: q[2].data ?? { focus_min: 25, short_min: 5, long_min: 15, long_every: 4, count_up: false, sound: 'chime' },
				calendars: await Promise.all((q[3].data ?? []).map((c) => kit.readable('calendars', c))),
				today_page_layout: describeLayouts(q[4].data)
			};
		}
	);

	registerWriteTools(kit);
}

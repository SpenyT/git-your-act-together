// The tools that change a user's data. Rules every one follows:
// - validate everything before the first write, so a bad request changes nothing;
// - write as the user (row-level security), never past a database constraint;
// - record the change in their commit log, marked "(via <assistant>)", like the app does;
// - answer with what no longer fits before its deadline, so the assistant can say so at once.
// Deliberately absent: deleting anything, end-to-end encryption, the passphrase, connecting
// calendars (their address is a secret), and the account itself. Those stay in the app.
import { z } from 'npm:zod@3';
import { type Kit, must, refused, ToolError } from './kit.ts';
import { type Row, waitRefusal } from './plan.ts';
import { daysBetween, LOCAL_TIME, MAX_DUE_DAYS, zonedToUtc } from './time.ts';
import { CARD_IDS, type CardId, COLUMNS, type Device, resolveLayout, shape, type Slot } from './vendor/cards.ts';

const DEVICES: Device[] = ['desktop', 'phone'];

/** The Today page's arrangement per device, as an assistant reads it: the shown cards in order, the hidden ones, and every card's limits. */
export function describeLayouts(saved: { desktop?: unknown; phone?: unknown } | null) {
	return Object.fromEntries(
		DEVICES.map((d) => {
			const list = resolveLayout(saved?.[d], d);
			return [
				d,
				{
					columns: COLUMNS[d],
					shown: list.filter((s) => !s.off).map((s) => ({ card: s.id, width: s.w, height: s.h })),
					hidden: list.filter((s) => s.off).map((s) => s.id),
					limits: Object.fromEntries(CARD_IDS.map((id) => [id, { width: shape(id, d).w, height: shape(id, d).h }]))
				}
			];
		})
	);
}

// the app's palette (web/src/lib/state/data.svelte.ts), for projects created here
const PALETTE = ['#6E8BFF', '#F07AB0', '#3CC8C8', '#B18CFF', '#59B8F5', '#FF8A65', '#D9C27A'];
const labelList = z
	.array(z.string().trim().min(1).max(32))
	.max(20)
	.describe("Labels: exam, assignment, reading, deliverable or other, or any name of the user's own (made if new). An exam label ends study the day before. Inner items get their parents' labels too.");
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A label name as it is matched: any case; "project" is what deliverable was once called. */
const norm = (name: string) => {
	const n = name.trim().toLowerCase();
	return n === 'project' ? 'deliverable' : n;
};

const when = z.string().regex(LOCAL_TIME, 'Use YYYY-MM-DD or YYYY-MM-DDTHH:MM, in the user\'s own time zone.');
const day = z.string().regex(DAY, 'Use YYYY-MM-DD.');
const itemId = z.string().uuid().describe('An item id from list_items.');
/** A project by id or by path ("MATH 221/labs"; a bare code finds a top-level project first, then the one sub-project with it). */
function findProject(projects: Row[], ref: string): Row | undefined {
	if (UUID.test(ref)) return projects.find((c) => c.id === ref.toLowerCase());
	const same = (c: Row, code: string) => c.code.trim().toLowerCase() === code.trim().toLowerCase();
	const parts = ref.split('/');
	if (parts.length === 1) {
		const any = projects.filter((c) => same(c, ref));
		return any.find((c) => !c.parent_id) ?? (any.length === 1 ? any[0] : undefined);
	}
	let up: Row | undefined;
	for (const code of parts) {
		up = projects.find((c) => (c.parent_id ?? null) === (up?.id ?? null) && same(c, code));
		if (!up) return undefined;
	}
	return up;
}
const projectRef = z.string().trim().min(1).max(130);
const waitList = z.array(projectRef).max(20);
const WAITS = 'Item ids, project ids or project paths such as "MATH 221/labs" (from list_items). Waiting on a project means waiting on all its unfinished work.';
type Node = { id: string; project: boolean };
/** What each waits_on entry names: an item (by id) or a project (by id or path). */
function waitTargets(items: Row[], projects: Row[], refs: string[]): Node[] {
	const out = new Map<string, Node>();
	for (const ref of refs) {
		const id = ref.toLowerCase();
		if (UUID.test(ref) && items.some((i) => i.id === id)) out.set(id, { id, project: false });
		else {
			const p = findProject(projects, ref);
			if (!p) throw new ToolError(`There is no item or project "${ref}". Use list_items for the ids.`);
			out.set(p.id, { id: p.id, project: true });
		}
	}
	return [...out.values()];
}
/** The deps rows for `waiter` waiting on each of `on`. */
const depRows = (waiter: Node, on: Node[]) =>
	on.map((t) => ({ item_id: waiter.project ? null : waiter.id, project_id: waiter.project ? waiter.id : null, on_item: t.project ? null : t.id, on_project: t.project ? t.id : null }));

/** 90 → "1h 30", 120 → "2h", 45 → "45m": how the app words a duration in the log. */
const duration = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m}m`);

export function registerWriteTools(kit: Kit) {
	const { tool, load, commit, status, ctx, today, out } = kit;
	const write = { write: true, adds: true } as const; // only adds rows
	const rewrite = { write: true, idempotent: true } as const;

	/** A due date as the instant it means in the user's zone; refuses impossible dates and typo'd years. */
	function dueAt(text: string): string {
		const at = zonedToUtc(text, ctx.tz);
		if (!at) throw new ToolError(`"${text}" is not a real date.`);
		if (daysBetween(today, kit.day(at)) > MAX_DUE_DAYS) throw new ToolError(`"${text}" is more than three years away. Is the year a typo?`);
		return at.toISOString();
	}
	/** Label ids for names (built-in keys or the user's own names, any case), making the user's own that are new. */
	async function labelIds(have: Row[], names: string[]): Promise<Map<string, string>> {
		const ids = new Map<string, string>();
		for (const l of have) ids.set(norm(l.key ?? l.name ?? ''), l.id);
		const fresh = [...new Set(names.map(norm))].filter((n) => !ids.has(n));
		const made = fresh.map((n) => ({ id: crypto.randomUUID(), name: names.find((x) => norm(x) === n)!.trim() }));
		if (made.length) must(await ctx.db.from('labels').insert(await Promise.all(made.map((l) => out('labels', l)))));
		for (const l of made) ids.set(norm(l.name), l.id);
		return ids;
	}
	const realDay = (text: string) => {
		if (!zonedToUtc(text, 'UTC')) throw new ToolError(`"${text}" is not a real date.`);
		return text;
	};

	tool(
		'add_items',
		'Add deadlines (exams, assignments, readings, deliverables) to the plan, creating a project the first time its code is used. Safe to retry: an item with the same project, title and due date is skipped. The reply says what no longer fits before its deadline.',
		{
			items: z
				.array(
					z.object({
						project: projectRef.optional().describe('Project code such as "SOEN 384", a path to a sub-project such as "SOEN 384/labs" (at most three levels), or a project id from list_items. What is new is created. Not needed with parent_id.'),
						parent_id: z.string().uuid().optional().describe("Put it inside this item (from list_items), in its project. Items nest at most three levels deep; the parent's estimate becomes the total of what is inside it."),
						project_name: z.string().trim().max(200).optional().describe('Full name, used only when the project is new.'),
						title: z.string().trim().min(1).max(300),
						labels: labelList.optional(),
						due: when.describe('Deadline in the user\'s own time zone; a bare date means 23:59 that day.'),
						estimate_minutes: z.number().int().min(1).max(60000).describe('Total working time needed, in minutes.'),
						difficulty: z.number().int().min(1).max(5).default(3).describe('1 easy to 5 hard; harder work starts earlier.'),
						notes: z.string().max(10000).optional(),
						waits_on: waitList.optional().describe(`What it waits on: it is planned after that work. ${WAITS}`)
					})
				)
				.min(1)
				.max(50)
		},
		async ({ items }) => {
			const { data } = await load();
			const all: Row[] = [...data.projects];
			const byId = new Map<string, Row>(data.projects.map((c) => [c.id, c]));
			const created: Row[] = [];
			/** The project a ref names, made (with whatever it sits in) if it is new. */
			const project = (ref: string, name?: string): Row => {
				const known = findProject(all, ref);
				if (known) return known;
				if (UUID.test(ref)) throw new ToolError(`There is no project with id ${ref}.`);
				const parts = ref.split('/').map((p) => p.trim());
				if (parts.length > 3 || parts.some((p) => !p)) throw new ToolError(`"${ref}" is not a project path: give up to three codes joined by "/".`);
				let up: Row | undefined;
				for (const [n, code] of parts.entries()) {
					const here: Row | undefined = findProject(all, parts.slice(0, n + 1).join('/'));
					if (here) {
						up = here;
						continue;
					}
					// a sub-project takes the colour of the one it sits in
					const c: Row = { id: crypto.randomUUID(), code: code.slice(0, 40), name: (n === parts.length - 1 && name) || code, color: up?.color ?? PALETTE[(data.projects.length + created.length) % PALETTE.length], parent_id: up?.id ?? null };
					created.push(c);
					all.push(c);
					up = c;
				}
				return up!;
			};
			// the database writes a time as +00:00 and dueAt() as Z: compare them as instants
			const have = new Set(data.items.map((i) => `${i.project_id}|${i.title.trim().toLowerCase()}|${i.due_at ? new Date(i.due_at).toISOString() : ''}`));
			const skipped: string[] = [];
			const rows: Row[] = [];
			const wanted = new Map<string, string[]>();
			const waits = new Map<string, string[]>();
			for (const i of items) {
				const pid = i.parent_id?.toLowerCase();
				const parent = pid ? data.items.find((x) => x.id === pid) : undefined;
				if (i.parent_id && !parent) throw new ToolError(`There is no item with id ${i.parent_id}.`);
				if (!parent && !i.project) throw new ToolError(`Give a project or a parent_id for "${i.title}".`);
				const c = parent ? byId.get(parent.project_id) : project(i.project!, i.project_name);
				const row = { id: crypto.randomUUID(), project_id: c?.id ?? null, parent_id: parent?.id ?? null, title: i.title, due_at: dueAt(i.due), est_minutes: i.estimate_minutes, difficulty: i.difficulty, notes: i.notes ?? null };
				const key = `${row.project_id}|${row.title.toLowerCase()}|${row.due_at}`;
				if (have.has(key)) skipped.push(row.title);
				else {
					rows.push(row);
					wanted.set(row.id, i.labels ?? []);
					if (i.waits_on?.length) waits.set(row.id, i.waits_on);
				}
				have.add(key);
			}
			// every wait is checked against the work as it will be, before anything is written
			const deps = [...waits].flatMap(([id, refs]) => depRows({ id, project: false }, waitTargets(data.items, all, refs)));
			const bad = deps.length && waitRefusal({ ...data, projects: all, items: [...data.items, ...rows] }, ctx.tz, deps.map((d) => [d.item_id!, (d.on_item ?? d.on_project)!]));
			if (bad) throw refused(bad);
			if (created.length) must(await ctx.db.from('projects').insert(await Promise.all(created.map((c) => out('projects', c)))));
			if (rows.length) {
				must(await ctx.db.from('items').insert(await Promise.all(rows.map((r) => out('items', r)))));
				if (deps.length) must(await ctx.db.from('deps').insert(deps));
				const ids = await labelIds(data.labels, [...wanted.values()].flat());
				const tagged = [...wanted].flatMap(([item_id, names]) => [...new Set(names.map((n) => ids.get(norm(n))!))].map((label_id) => ({ item_id, label_id })));
				if (tagged.length) must(await ctx.db.from('item_labels').insert(tagged));
				await commit(rows.length === 1 ? `add: ${rows[0].title}` : `add: ${rows.length} items`, rows.length === 1 ? rows[0].id : null);
			}
			const code = new Map([...data.projects, ...created].map((c) => [c.id, c.code]));
			return {
				added: rows.map((r) => ({ id: r.id, title: r.title, project: code.get(r.project_id), due: r.due_at })),
				already_existed: skipped,
				created_projects: created.map((c) => c.code),
				...(await status())
			};
		},
		write
	);

	tool(
		'update_item',
		'Change an item: its title, notes, deadline, estimate, difficulty, labels, project, parent or what it waits on, or mark it done (or not done), or archive it. Only the fields you give change. Changing the deadline, estimate or difficulty re-plans it. Marking an item done marks what is inside it done too.',
		{
			item_id: itemId,
			title: z.string().trim().min(1).max(300).optional(),
			notes: z.string().max(10000).nullable().optional().describe('null clears the notes.'),
			due: when.optional(),
			estimate_minutes: z.number().int().min(1).max(60000).optional().describe('Not for an item split into subtasks: its estimate is their total.'),
			difficulty: z.number().int().min(1).max(5).optional(),
			done: z.boolean().optional(),
			archived: z.boolean().optional().describe('true puts it away, with what is inside it: out of the plan and the app, without marking it done. false brings it back.'),
			status: z.enum(['todo', 'doing', 'review', 'done']).optional().describe('The board column. done and status=done are the same thing.'),
			priority: z.number().int().min(1).max(4).optional().describe('1 is the most urgent.'),
			labels: labelList.optional().describe('Replaces the labels put on this item itself.'),
			project_id: z.string().uuid().nullable().optional().describe("Move it, and what is inside it, to this project (an id from list_items); null for no project. Not for an item inside another: it stays in its parent's project."),
			parent_id: z.string().uuid().nullable().optional().describe("Put it inside this item (it joins that item's project); null takes it out. Items nest at most three levels deep."),
			waits_on: waitList.optional().describe(`Replaces what it waits on; [] waits on nothing. ${WAITS}`)
		},
		async (a) => {
			const { data } = await load();
			const it = data.items.find((i) => i.id === a.item_id);
			if (!it) throw new ToolError('There is no such item. Use list_items for the ids.');
			const patch: Row = {};
			if (a.title !== undefined) patch.title = a.title;
			if (a.notes !== undefined) patch.notes = a.notes;
			if (a.due !== undefined) patch.due_at = dueAt(a.due);
			if (a.difficulty !== undefined) patch.difficulty = a.difficulty;
			// the database sets done_at from the status (and closes or reopens the items around it)
			const column = a.status ?? (a.done === undefined ? undefined : a.done ? 'done' : it.status === 'done' ? 'todo' : it.status); // not `status`: that is the helper below
			if (column !== undefined) patch.status = column;
			if (a.priority !== undefined) patch.priority = a.priority;
			if (a.archived !== undefined) patch.archived = a.archived;
			if (a.estimate_minutes !== undefined) {
				if (data.items.some((i) => i.parent_id === it.id)) throw new ToolError('This item is split into sub-items, so its estimate is their total. Change one of them instead.');
				patch.est_minutes = a.estimate_minutes;
			}
			if (a.project_id !== undefined) {
				if (a.project_id && !data.projects.some((c) => c.id === a.project_id!.toLowerCase())) throw new ToolError(`There is no project with id ${a.project_id}.`);
				if (it.parent_id && a.parent_id === undefined) throw new ToolError('This item is inside another, so it stays in its project. Give parent_id null to take it out first.');
				patch.project_id = a.project_id?.toLowerCase() ?? null;
			}
			if (a.parent_id !== undefined) {
				if (a.parent_id && !data.items.some((i) => i.id === a.parent_id!.toLowerCase())) throw new ToolError(`There is no item with id ${a.parent_id}.`);
				patch.parent_id = a.parent_id?.toLowerCase() ?? null;
			}
			if (!Object.keys(patch).length && a.labels === undefined && a.waits_on === undefined) throw new ToolError('Nothing to change: give at least one field besides item_id.');
			const deps = a.waits_on && depRows({ id: it.id, project: false }, waitTargets(data.items, data.projects, a.waits_on));
			const bad = deps?.length && waitRefusal({ ...data, deps: data.deps.filter((d) => d.item_id !== it.id) }, ctx.tz, deps.map((d) => [it.id, (d.on_item ?? d.on_project)!]));
			if (bad) throw refused(bad);
			if (Object.keys(patch).length) must(await ctx.db.from('items').update(await out('items', patch)).eq('id', it.id));
			if (deps) {
				must(await ctx.db.from('deps').delete().eq('item_id', it.id));
				if (deps.length) must(await ctx.db.from('deps').insert(deps));
				patch.waits_on = a.waits_on;
			}
			if (a.labels !== undefined) {
				const ids = await labelIds(data.labels, a.labels);
				must(await ctx.db.from('item_labels').delete().eq('item_id', it.id));
				const tagged = [...new Set(a.labels.map((n) => ids.get(norm(n))!))].map((label_id) => ({ item_id: it.id, label_id }));
				if (tagged.length) must(await ctx.db.from('item_labels').insert(tagged));
				patch.labels = a.labels;
			}
			const verb = a.archived !== undefined && Object.keys(patch).length === 1 ? (a.archived ? 'archive' : 'restore') : a.done === true ? 'done' : a.done === false && Object.keys(patch).length === 1 ? 'reopen' : 'edit';
			await commit(`${verb}: ${a.title ?? it.title}`, it.id);
			return { updated: { id: it.id, title: a.title ?? it.title, fields: Object.keys(patch) }, ...(await status()) };
		},
		rewrite
	);

	tool(
		'log_work',
		'Record time the user worked on an item. The plan shrinks by that much. Use only for work the user says they did.',
		{
			item_id: itemId,
			minutes: z.number().int().min(1).max(1440),
			date: day.optional().describe("The day it was worked, in the user's time zone; today if omitted. Not in the future.")
		},
		async ({ item_id, minutes, date }) => {
			const { data } = await load();
			const it = data.items.find((i) => i.id === item_id);
			if (!it) throw new ToolError('There is no such item. Use list_items for the ids.');
			const on = date ? realDay(date) : today;
			if (on > today) throw new ToolError('Work can only be logged for today or earlier.');
			const r = await ctx.db.from('logs').insert({ item_id, date: on, minutes }).select('id').single();
			must(r);
			await commit(`push: ${duration(minutes)} ${it.title}`, it.id);
			const total = data.logs.filter((l) => l.item_id === item_id).reduce((s, l) => s + l.minutes, 0) + minutes;
			return { logged: { id: r.data?.id, item: it.title, minutes, date: on }, remaining_minutes: Math.max(0, it.est_minutes - total), ...(await status()) };
		},
		write
	);

	tool(
		'set_availability',
		'Set how many minutes the user can work on each weekday. Give only the weekdays that change. The whole plan is recomputed.',
		{
			hours: z.array(z.object({ weekday: z.enum(WEEKDAYS), minutes: z.number().int().min(0).max(1440) })).min(1).max(7)
		},
		async ({ hours }) => {
			await kit.guard();
			const rows = hours.map((h) => ({ user_id: ctx.userId, weekday: WEEKDAYS.indexOf(h.weekday), minutes: h.minutes }));
			must(await ctx.db.from('availability').upsert(rows));
			return { set: hours, ...(await status()) };
		},
		rewrite
	);

	tool(
		'set_day_override',
		"Change the working minutes of one specific date (0 for a day off), or put it back to its weekday's normal hours with minutes = null.",
		{ date: day, minutes: z.number().int().min(0).max(1440).nullable() },
		async ({ date, minutes }) => {
			await kit.guard();
			realDay(date);
			must(minutes === null ? await ctx.db.from('day_overrides').delete().eq('date', date) : await ctx.db.from('day_overrides').upsert({ user_id: ctx.userId, date, minutes }));
			return { date, minutes, ...(await status()) };
		},
		rewrite
	);

	tool(
		'set_study_method',
		'Change the study timer: focus, short break and long break lengths in minutes (focus 0 is an open-ended stopwatch with no breaks), how many focus runs before a long break, counting up instead of down, and the end sound. Only the fields you give change.',
		{
			focus_min: z.number().int().min(0).max(600).optional(),
			short_min: z.number().int().min(1).max(120).optional(),
			long_min: z.number().int().min(1).max(120).optional(),
			long_every: z.number().int().min(1).max(12).optional(),
			count_up: z.boolean().optional(),
			sound: z.enum(['chime', 'bell', 'beep', 'none']).optional()
		},
		async (patch) => {
			await kit.guard();
			const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
			if (!Object.keys(set).length) throw new ToolError('Nothing to change: give at least one field.');
			const r = await ctx.db.from('study').upsert({ user_id: ctx.userId, ...set }).select('focus_min, short_min, long_min, long_every, count_up, sound').single();
			must(r);
			return { study_timer: r.data };
		},
		rewrite
	);

	tool(
		'update_project',
		"Change a project: its code, name, colour, note, labels, the project it sits in, or what it waits on (every item in it then waits too). Only the fields you give change. `archived` puts the project away with everything in it: out of the plan and the app until it is set back to false.",
		{
			project_id: z.string().uuid().describe('A project id from list_items.'),
			code: z.string().trim().min(1).max(40).optional(),
			name: z.string().trim().min(1).max(200).optional(),
			color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour such as #6E8BFF.').optional(),
			note: z.string().max(2000).nullable().optional().describe('What the project is about; null clears it.'),
			archived: z.boolean().optional(),
			parent: projectRef.nullable().optional().describe('Put it inside this project (an id or a path such as "MATH 221"); null makes it top-level. Projects nest at most three levels deep.'),
			labels: labelList.optional().describe('Replaces the labels put on this project itself. They apply to its items too.'),
			waits_on: waitList.optional().describe(`Replaces what the project waits on; [] waits on nothing. ${WAITS}`)
		},
		async ({ project_id, parent, labels, waits_on, ...patch }) => {
			const set: Row = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
			if (!Object.keys(set).length && parent === undefined && labels === undefined && waits_on === undefined) throw new ToolError('Nothing to change: give at least one field besides project_id.');
			const { data } = await load();
			const id = project_id.toLowerCase();
			if (!data.projects.some((c) => c.id === id)) throw new ToolError('There is no such project. Use list_items for the ids.');
			if (parent !== undefined) {
				const up = parent === null ? null : findProject(data.projects, parent);
				if (up === undefined) throw new ToolError(`There is no project "${parent}". Use list_items for the projects.`);
				set.parent_id = up?.id ?? null;
			}
			const deps = waits_on && depRows({ id, project: true }, waitTargets(data.items, data.projects, waits_on));
			const bad = deps?.length && waitRefusal({ ...data, deps: data.deps.filter((d) => d.project_id !== id) }, ctx.tz, deps.map((d) => [id, (d.on_item ?? d.on_project)!]));
			if (bad) throw refused(bad);
			if (Object.keys(set).length) must(await ctx.db.from('projects').update(await out('projects', set)).eq('id', id));
			if (deps) {
				must(await ctx.db.from('deps').delete().eq('project_id', id));
				if (deps.length) must(await ctx.db.from('deps').insert(deps));
			}
			if (labels !== undefined) {
				const ids = await labelIds(data.labels, labels);
				must(await ctx.db.from('project_labels').delete().eq('project_id', id));
				const tagged = [...new Set(labels.map((n) => ids.get(norm(n))!))].map((label_id) => ({ project_id: id, label_id }));
				if (tagged.length) must(await ctx.db.from('project_labels').insert(tagged));
			}
			const r = await ctx.db.from('projects').select('id, code, name, color, note, archived, parent_id').eq('id', id).single();
			must(r);
			return { project: await kit.readable('projects', r.data!), ...(labels !== undefined && { labels }), ...(waits_on !== undefined && { waits_on: deps!.map((d) => d.on_item ?? d.on_project) }) }; // what was stored, opened if it is sealed
		},
		rewrite
	);

	tool(
		'toggle_calendar',
		"Turn an imported calendar's busy time on or off in the plan, without deleting it. Calendar ids come from get_settings.",
		{ calendar_id: z.string().uuid(), enabled: z.boolean() },
		async ({ calendar_id, enabled }) => {
			await kit.guard();
			const r = await ctx.db.from('calendars').update({ enabled }).eq('id', calendar_id).select('id');
			must(r);
			if (!r.data?.length) throw new ToolError('There is no such calendar. Use get_settings for the ids.');
			return { calendar_id, enabled, ...(await status()) };
		},
		rewrite
	);

	tool(
		'set_layout',
		"Arrange the cards of the Today page, on desktop, on phone, or on both at once. `cards` lists the cards to show, in reading order; a card left out is hidden (it can be listed again later). A size left out keeps the card's current one. Widths are in grid columns (12 on desktop, 2 on phone) and each card has limits: get_settings shows the current arrangement and the limits. reset puts the default arrangement back. The open app updates at once.",
		{
			device: z.enum(['desktop', 'phone', 'both']),
			cards: z
				.array(
					z.object({
						card: z.enum(CARD_IDS as [CardId, ...CardId[]]),
						width: z.number().int().optional(),
						height: z.number().int().optional().describe('In rows of 56 px.')
					})
				)
				.max(CARD_IDS.length)
				.optional(),
			reset: z.boolean().optional()
		},
		async ({ device, cards, reset }) => {
			if (!cards === !reset) throw new ToolError('Give either cards or reset: true.');
			const ids = cards?.map((c) => c.card) ?? [];
			if (new Set(ids).size !== ids.length) throw new ToolError('A card is listed twice.');
			if (device === 'both' && cards?.some((c) => c.width !== undefined))
				throw new ToolError('Widths differ between desktop (12 columns) and phone (2): set widths one device at a time.');
			await kit.guard();
			const devices = device === 'both' ? DEVICES : [device];
			const q = await ctx.db.from('layouts').select('desktop, phone').maybeSingle();
			must(q);
			const saved: Partial<Record<Device, unknown>> = q.data ?? {};
			const next: Partial<Record<Device, Slot[] | null>> = {};
			for (const d of devices) {
				if (reset) {
					next[d] = null;
					continue;
				}
				const now = resolveLayout(saved[d], d);
				const size = (id: CardId, n: number | undefined, which: 'w' | 'h') => {
					const [lo, hi] = shape(id, d)[which];
					const v = n ?? now.find((s) => s.id === id)![which];
					if (v < lo || v > hi) throw new ToolError(`On ${d}, the ${id} card's ${which === 'w' ? 'width' : 'height'} must be ${lo === hi ? lo : `${lo} to ${hi}`}.`);
					return v;
				};
				const shown = cards!.map((c) => ({ id: c.card, w: size(c.card, c.width, 'w'), h: size(c.card, c.height, 'h') }));
				next[d] = [...shown, ...now.filter((s) => !ids.includes(s.id)).map((s) => ({ id: s.id, w: s.w, h: s.h, off: true }))];
			}
			must(await ctx.db.from('layouts').upsert({ user_id: ctx.userId, ...next }));
			return { today_page_layout: describeLayouts({ ...saved, ...next }) };
		},
		rewrite
	);
}

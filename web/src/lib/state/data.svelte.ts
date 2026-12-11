import type { Json } from '../database.types.js';
import { sha1, workspace, type EngineWorkspace, type Kind, type PlanInput, type Rule } from '../engine/index.js';
import { fromServer, memo } from '../memo.js';
import { fmtMinutes, localDate } from '../date.js';
import { supabase, type Row } from '../supabase.js';
import { buildPlanInput, buildSnapshot } from './plan-input.js';
import { depRow, target, waiter, type Dep } from '../deps.js';
import { takeOut, type Removal, type Roots } from '../removal.js';
import { projectPaths, projectTree } from '../projects.js';
import { DEFAULT_STUDY, type Step, type Study } from '../timer.js';
import { ruleMessage } from '../rules.js';
import { paged } from '../paged.js';
import { FIELDS, isSealed, openRow, sealRow, UNREADABLE, type Table } from '../vault.js';
import { vault } from './vault.svelte.js';
import { copy } from '../copy.js';

type Rec = Record<string, unknown>;

/**
 * Project inks (Graphite), assigned in order so neighbours are easy to tell apart. Muted-vivid so
 * they read on both themes; the signal lime, the status green/amber/red and greys (which read as
 * "other work" on the deadline runways) are deliberately absent.
 */
/** The database's length limits for a project's text (projects_*_len). */
export const PROJECT_LIMITS = { code: 40, name: 200, note: 2000 } as const;

export const PALETTE = ['#6E8BFF', '#F07AB0', '#3CC8C8', '#B18CFF', '#59B8F5', '#FF8A65', '#D9C27A'];

type Ticket = Row<'items'>;
/** The projects by id. A ticket may have none, so asking for a missing or null id just finds nothing. */
class ProjectMap extends Map<string, Row<'projects'>> {
	override get(id: string | null | undefined) {
		return id ? super.get(id) : undefined;
	}
}
type Item = Ticket & { due_at: string };

/** What deleting an item takes with it, kept so the delete can be undone (see `snapshot` and `restore`). */
/** Where some items' sessions are: their pins, and where the planner last put the rest. Kept so a move can be undone and redone. */
export interface Placement {
	ids: string[];
	pins: Row<'pins'>[];
	prev: { item_id: string; date: string; minutes: number }[];
}

/** A save step that found nothing to do. */
const OK = { error: null };
/** A table a refresh left out (see fetch): load() keeps what it has. */
const SKIP = { data: undefined, error: null };
/** No blockers: one shared empty list, so an item with none reads the same value every time. */
const NONE: string[] = [];

/** Rows by key, in their order; a null key is left out. */
function group<T>(rows: T[], key: (r: T) => string | null | undefined): Map<string, T[]> {
	const out = new Map<string, T[]>();
	for (const r of rows) {
		const k = key(r);
		if (k) (out.get(k) ?? out.set(k, []).get(k)!).push(r);
	}
	return out;
}

/** `kind`: a built-in label to put on it (applying inside); `labels`: more labels to put on it. */
export type ItemInput = Pick<Ticket, 'project_id' | 'title' | 'due_at' | 'est_minutes' | 'difficulty'> & {
	notes?: string | null;
	id?: string;
	parent_id?: string | null;
	status?: Ticket['status'];
	priority?: number;
	kind?: Kind | null;
	labels?: LabelPick[];
};

/** At most this many labels on one item or project. */
export const MAX_LABELS = 20;
/**
 * Every row of a table. The server answers at most 1000 rows a request, and a row that is edited moves to the
 * end of the table: without paging, an edited ticket on a big board fell out of what loaded and vanished.
 * `order` makes the pages stable (a key that is unique together). Read in batches (see paged.ts), never in one go.
 */
async function every<T extends 'projects' | 'items' | 'logs' | 'deps' | 'item_labels'>(table: T, order: string[]): Promise<{ data: Row<T>[]; error: null } | { data: null; error: { message: string } }> {
	const r = await paged((from, to, count) => {
		let q = supabase.from(table).select('*', count ? { count: 'exact' } : undefined);
		for (const o of order) q = q.order(o);
		return q.range(from, to);
	});
	return r.error ? { data: null, error: r.error } : { data: r.data as unknown as Row<T>[], error: null };
}

/** The database's length limits for a label's text (labels_*_len). */
export const LABEL_LIMITS = { name: 32, note: 2000 } as const;
/** A label as it is put on something: which, and whether it applies to everything inside too. */
export type LabelPick = { label_id: string; cascade: boolean };

/**
 * All of the signed-in user's data, loaded once. Writes update the UI first and
 * save in the background; a failed save sets `error` and reloads from the server.
 */
class AppData {
	userId = '';
	/** Where new work goes: the user's personal workspace. ponytail: one workspace per user until sharing ships; then a row takes its parent's. */
	workspaceId = '';
	projects = $state<Row<'projects'>[]>([]);
	/** Every ticket: the planner's items, and the backlog tickets that have no due date. */
	tickets = $state<Ticket[]>([]);
	/** The tickets with a due date: what the planner, the calendar and the timeline see. */
	logs = $state<Row<'logs'>[]>([]);
	availability = $state<Row<'availability'>[]>([]);
	overrides = $state<Row<'day_overrides'>[]>([]);
	/** Study time placed on a day by hand; the planner works around it. */
	pins = $state<Row<'pins'>[]>([]);
	/** An item or project waits on an item or project (see deps.ts). */
	deps = $state<Dep[]>([]);
	/** Days an item must not be planned on ("skip for now"). */
	skips = $state<Row<'skips'>[]>([]);
	/** Built-in and the user's own labels, and what they are on. */
	labels = $state<Row<'labels'>[]>([]);
	itemLabels = $state<Row<'item_labels'>[]>([]);
	projectLabels = $state<Row<'project_labels'>[]>([]);
	/** The change log, newest first (the last 200). */
	commits = $state<Row<'commits'>[]>([]);
	/** Imported calendars and their busy minutes per day. */
	calendars = $state<Row<'calendars'>[]>([]);
	busyBlocks = $state<Row<'busy_blocks'>[]>([]);
	/** The study timer: method and running state, shared by all your devices. */
	/** False until the first load finishes: the layout shows a skeleton instead of pages. */
	loaded = $state(false);
	study = $state<Study>({ ...DEFAULT_STUDY, run_id: crypto.randomUUID() });
	/** How the Today page is arranged on each kind of device, as saved (see dashboard/cards.ts). */
	layouts = $state<Record<'desktop' | 'phone', unknown>>({ desktop: null, phone: null });
	today = $state(localDate());
	/** Message from the last failed save, for the UI to show. */
	error = $state('');

	/** Busy minutes per day across enabled calendars (capped at a whole day). */
	busyByDate = $derived.by(() => {
		const on = new Set(this.calendars.filter((c) => c.enabled).map((c) => c.id));
		const m: Record<string, number> = {};
		for (const b of this.busyBlocks) if (on.has(b.calendar_id)) m[b.date] = Math.min(1440, (m[b.date] ?? 0) + b.minutes);
		return m;
	});

	/**
	 * The planned sessions of the last plan, offered back to the next one so a change moves only what
	 * it must (a plain field on purpose: the plan reads it, and it isn't something to react to).
	 */
	/** What each table last got from the server (see load). */
	private fromServer = fromServer();

	private prev: { item_id: string; date: string; minutes: number }[] = [];

	/** A change that asks for an item to be planned afresh (not the stable layout it had): its old days are forgotten. */
	private forget(id: string) {
		this.prev = this.prev.filter((c) => c.item_id !== id);
	}

	/**
	 * The engine's view of every item, project and wait: what decides the plan, the totals and the rules. Built again
	 * only when what the engine reads changed: a refresh that brought nothing new, or a title or notes edit, keeps it,
	 * and with it the plan, the totals and everything drawn from them.
	 */
	private wsOf = memo(workspace);
	ws = $derived.by(() => {
		const json = JSON.stringify(
			buildSnapshot({ projects: this.projects, items: this.tickets, logs: this.logs, deps: this.deps, labels: this.labels, itemLabels: this.itemLabels, projectLabels: this.projectLabels })
		);
		return this.wsOf([json], json);
	});

	labelById = $derived(new Map(this.labels.map((l) => [l.id, l])));
	/** The built-in label with this key ("exam" …). */
	builtin(key: Kind): Row<'labels'> | undefined {
		return this.labels.find((l) => l.key === key);
	}
	/** Every label that applies to an item: its own, then those reaching down from its parents and project. */
	labelsOf(itemId: string): Row<'labels'>[] {
		return (this.facts.items[itemId]?.labels ?? []).map((id) => this.labelById.get(id)).filter((l): l is Row<'labels'> => !!l);
	}
	/** The labels put on an item or project itself, with their cascade switch. */
	ownLabels(ownerId: string): LabelPick[] {
		return [...this.itemLabels.filter((l) => l.item_id === ownerId), ...this.projectLabels.filter((l) => l.project_id === ownerId)].map((l) => ({ label_id: l.label_id, cascade: l.cascade }));
	}
	/** The first built-in label that applies to an item: what it is (exam, reading …), if anything. */
	kindOf(itemId: string): Kind | null {
		return (this.labelsOf(itemId).find((l) => l.key)?.key as Kind | undefined) ?? null;
	}

	/** Recomputed in WASM when the workspace or what the plan reads (hours, pins, skips, busy days, today) changed. */
	private planOf = memo(({ ws, input }: { ws: EngineWorkspace; input: PlanInput }) => {
		const plan = ws.plan({ ...input, prev: this.prev });
		this.prev = plan.days.flatMap((d) => d.chunks.filter((c) => !c.pinned).map((c) => ({ item_id: c.item_id, date: d.date, minutes: c.minutes })));
		return plan;
	});
	plan = $derived.by(() => {
		const input = buildPlanInput(this, this.today);
		// prev isn't part of the key: the same workspace and input plan the same days the last plan did
		return this.planOf([this.ws, JSON.stringify(input)], { ws: this.ws, input });
	});

	/** What holds each item and project up that isn't done yet: one engine call for all of them, per workspace. */
	blockersOf = $derived(this.ws.allBlockers());
	/** The unfinished work holding `id` back: its own waits, then those of what it sits in. */
	blockers(id: string): string[] {
		return this.blockersOf.get(id) ?? NONE;
	}

	/** Per item and per project: estimate, logged, remaining and open work, each minute counted once; and each item's depth, exam study and top project. */
	facts = $derived(this.ws.rollup());

	/** Archived itself or inside something archived (an item, its parent, its project): out of the plan and every view. */
	archivedIds = $derived(new Set(this.facts.archived));
	isArchived(id: string): boolean {
		return this.archivedIds.has(id);
	}
	/** Tickets that aren't archived (the same array when nothing is, so what reads it keeps its memo). */
	live = $derived(this.archivedIds.size ? this.tickets.filter((t) => !this.archivedIds.has(t.id)) : this.tickets);
	/** Dated items that aren't archived: what the views show. */
	items = $derived(this.live.filter((i): i is Item => !!i.due_at));
	/** Projects that aren't archived. */
	liveProjects = $derived(this.archivedIds.size ? this.projects.filter((p) => !this.archivedIds.has(p.id)) : this.projects);

	/** Exam study, its own or its parent's: it ends the day before. */
	isExam(id: string): boolean {
		return this.facts.items[id]?.exam ?? false;
	}

	projectById = $derived(new ProjectMap(this.projects.map((c) => [c.id, c])));
	itemById = $derived(new Map(this.items.map((i) => [i.id, i])));
	ticketById = $derived(new Map(this.tickets.map((i) => [i.id, i])));
	/** Lookups the board reads once per card: built in one pass so a card never scans every ticket. */
	kidsByParent = $derived(group(this.live, (t) => t.parent_id));
	/** The top-level tickets of each project (not its sub-projects'). */
	topByProject = $derived(group(this.live, (t) => (t.parent_id ? null : t.project_id)));
	waitsByWaiter = $derived(group(this.deps, waiter));
	overloadedById = $derived(new Map(this.plan.overloaded.map((o) => [o.item_id, o])));
	/** Projects that hold another project. */
	parentProjects = $derived(new Set(this.projects.map((p) => p.parent_id).filter((x): x is string => !!x)));
	/** Total minutes logged per item, for progress. */
	loggedByItem = $derived(
		this.logs.reduce((m, l) => m.set(l.item_id, (m.get(l.item_id) ?? 0) + l.minutes), new Map<string, number>())
	);

	/**
	 * Fetch everything. A background refresh discards its result if a local change happened
	 * while it was in flight (the server copy would be older than the screen) and tries again;
	 * `force` is for recovering from a failed save, where the server copy is the truth.
	 */
	/**
	 * Ask the server for everything. It needs only the session, so the start-up sends it while the engine and the
	 * vault are still loading (see (app)/+layout.ts) and hands the answer to `start`.
	 * PostgREST caps a response at 1000 rows: the tables that grow with the work are read in batches.
	 */
	fetch(only?: ReadonlySet<string>) {
		// `only`: a live-sync refresh asks again for just the tables that changed; the others answer SKIP
		let n = 0;
		const want = <T,>(table: string, q: () => PromiseLike<T>): PromiseLike<T> => (n++, !only || only.has(table) ? q() : Promise.resolve(SKIP as T));
		const all = Promise.all([
			want('projects', () => every('projects', ['id'])),
			want('items', () => every('items', ['id'])),
			want('logs', () => every('logs', ['id'])),
			want('availability', () => supabase.from('availability').select('*')),
			want('day_overrides', () => supabase.from('day_overrides').select('*')),
			want('pins', () => supabase.from('pins').select('*')),
			want('calendars', () => supabase.from('calendars').select('*').order('created_at')),
			want('busy_blocks', () => supabase.from('busy_blocks').select('*')),
			want('study', () => supabase.from('study').select('*').maybeSingle()),
			want('deps', () => every('deps', ['id'])),
			want('skips', () => supabase.from('skips').select('*')),
			want('commits', () => supabase.from('commits').select('*').order('at', { ascending: false }).limit(200)),
			want('layouts', () => supabase.from('layouts').select('*').maybeSingle()),
			want('workspace', () => supabase.rpc('personal_workspace')), // no event names it: full loads only
			want('labels', () => supabase.from('labels').select('*').order('created_at')),
			want('item_labels', () => every('item_labels', ['item_id', 'label_id'])),
			want('project_labels', () => supabase.from('project_labels').select('*'))
		]);
		this.tables = n; // how many answers a whole copy holds (see `start`)
		return all;
	}
	private tables = 0;

	/** `only`: reload just these tables (live sync); everything else keeps what it has. */
	/** `fromCopy`: `rows` is this browser's copy of an earlier answer, opened with `keys` (see `showCopy`). */
	async load(
		userId = this.userId,
		{
			force = false,
			rows,
			only,
			fromCopy = false,
			keys = vault.keys
		}: { force?: boolean; rows?: ReturnType<AppData['fetch']>; only?: ReadonlySet<string>; fromCopy?: boolean; keys?: CryptoKey[] | null } = {}
	) {
		this.userId = userId;
		const writesAtStart = this.writes;
		const res = await (rows ?? this.fetch(only));
		const failed = res.find((r) => r.error);
		if (failed?.error) throw new Error(failed.error.message);
		const [qProjects, qItems, qLogs, qAvailability, qOverrides, qPins, qCalendars, qBusyBlocks, qStudy, qDeps, qSkips, qCommits, qLayouts, qWorkspace, qLabels, qItemLabels, qProjectLabels] = res;
		const got = (q: unknown) => q !== SKIP;
		if (got(qWorkspace)) this.workspaceId = (qWorkspace.data as string | null) ?? '';

		// The text columns are decrypted here, so everything past this point (state, planner, pages) sees plain text.
		const text = {} as Record<Table, Rec[]>;
		for (const [t, q] of [['projects', qProjects], ['items', qItems], ['calendars', qCalendars], ['commits', qCommits], ['labels', qLabels]] as const) if (got(q)) text[t] = q.data ?? [];
		const tables = Object.keys(text) as Table[];
		const key = keys;
		const isPlain = (t: Table, r: Rec) => FIELDS[t].some((f) => typeof r[f] === 'string' && !isSealed(r[f]));
		if (!key && tables.some((t) => text[t].some((r) => FIELDS[t].some((f) => isSealed(r[f]))))) {
			if (fromCopy) return; // no key in this browser: the copy waits for the vault
			void vault.recheck(); // encryption was turned on elsewhere: the layout asks for the passphrase
			return;
		}
		let unfinished = false; // some text is still plain on the server while encryption is on
		if (key) {
			for (const t of tables) {
				unfinished ||= text[t].some((r) => isPlain(t, r));
				text[t] = await Promise.all(text[t].map((r) => openRow(key, userId, t, r)));
			}
		}

		if (fromCopy && this.served) return; // the server's answer came first
		if (!force && (this.writes !== writesAtStart || this.pending)) {
			this.refresh(only);
			return;
		}
		// a table the server sent back unchanged keeps its array: a refresh that brought nothing new reruns nothing
		// (a table left out of this refresh isn't touched at all)
		const put = <T,>(table: string, q: unknown, next: () => T, get: () => unknown, set: (x: T) => void) => got(q) && this.fromServer(table, next(), get, set);
		put('projects', qProjects, () => text.projects as Row<'projects'>[], () => this.projects, (x) => (this.projects = x));
		put('items', qItems, () => text.items as Row<'items'>[], () => this.tickets, (x) => (this.tickets = x));
		put('logs', qLogs, () => qLogs.data ?? [], () => this.logs, (x) => (this.logs = x));
		put('availability', qAvailability, () => qAvailability.data ?? [], () => this.availability, (x) => (this.availability = x));
		put('day_overrides', qOverrides, () => qOverrides.data ?? [], () => this.overrides, (x) => (this.overrides = x));
		put('pins', qPins, () => qPins.data ?? [], () => this.pins, (x) => (this.pins = x));
		put('calendars', qCalendars, () => text.calendars as Row<'calendars'>[], () => this.calendars, (x) => (this.calendars = x));
		put('busy_blocks', qBusyBlocks, () => qBusyBlocks.data ?? [], () => this.busyBlocks, (x) => (this.busyBlocks = x));
		put('deps', qDeps, () => qDeps.data ?? [], () => this.deps, (x) => (this.deps = x));
		put('skips', qSkips, () => qSkips.data ?? [], () => this.skips, (x) => (this.skips = x));
		put('commits', qCommits, () => text.commits as Row<'commits'>[], () => this.commits, (x) => (this.commits = x));
		put('labels', qLabels, () => text.labels as Row<'labels'>[], () => this.labels, (x) => (this.labels = x));
		put('item_labels', qItemLabels, () => (qItemLabels.data as Row<'item_labels'>[] | null) ?? [], () => this.itemLabels, (x) => (this.itemLabels = x));
		put('project_labels', qProjectLabels, () => (qProjectLabels.data as Row<'project_labels'>[] | null) ?? [], () => this.projectLabels, (x) => (this.projectLabels = x));
		// no row yet: a default, made once (its run_id is random, so a new one would always differ)
		put('study', qStudy, () => qStudy.data as Study | null, () => this.study, (x) => (this.study = x ?? { ...DEFAULT_STUDY, run_id: crypto.randomUUID() }));
		put('layouts', qLayouts, () => qLayouts.data, () => this.layouts, (x) => (this.layouts = { desktop: x?.desktop ?? null, phone: x?.phone ?? null }));
		this.today = localDate();
		if (!fromCopy) this.served = true; // the server's rows are in: a copy that comes later doesn't write over them
		if (!this.loaded) {
			// The first page needs the plan. Made here, it is one task and the page another: together they were one long
			// task (4x CPU: about 130 ms of planning, then 250 of building the cards). Both are kept, so nothing runs twice.
			void this.plan;
			void this.facts;
			// scheduler.yield resumes ahead of the tasks already waiting (a setTimeout would queue the page behind them)
			const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
			await (s?.yield ? s.yield() : new Promise((next) => setTimeout(next)));
			if (this.userId !== userId || (fromCopy && this.served)) return; // signed out, or the server's answer came meanwhile
		}
		this.loaded = true;
		if (fromCopy) return; // what follows acts on the server's copy, which hasn't come yet
		// what the server sent is kept for the next visit, after this one has painted (and not after a sign-out)
		const sent = res.flatMap((q, i): [number, unknown][] => (got(q) ? [[i, { data: q.data, error: null }]] : []));
		if (sent.length)
			(globalThis.requestIdleCallback ?? setTimeout)(() => {
				if (this.loaded && this.userId === userId) void copy.put(userId, sent);
			});
		// an older tab or device wrote plain text after encryption was turned on: finish the job
		if (unfinished && !this.converting) void this.convert('seal').catch(() => undefined);
		// a rotation was cut short on this account: finish re-encrypting the rest
		if (vault.previous && !this.converting) void this.finishRotation().catch(() => undefined);
	}

	/** Load everything and start live sync and background calendar refresh. */
	/** `rows`: the answer of a `fetch` already sent. */
	/** True while the pages show this browser's copy of the last visit and the server's answer is on its way. */
	updating = $state(false);

	/** True once the server's answer has been shown: a copy that comes later is not. */
	private served = false;

	/**
	 * The last visit's data, from this browser, shows at once: it needs only the engine, not the server (the vault
	 * check runs meanwhile). Sealed text opens with the key this browser kept; without one the copy waits. The
	 * server's answer replaces it in `start` (a table that hasn't changed keeps its array, so nothing redraws for it).
	 * Call `fetch` first: it says how many tables a copy holds.
	 */
	async showCopy(userId: string) {
		if (this.served) return;
		const kept = await copy.get(userId, this.tables);
		if (!kept || this.served) return;
		this.updating = true;
		const rows = Promise.resolve(kept) as ReturnType<AppData['fetch']>;
		await this.load(userId, { rows, fromCopy: true, keys: await vault.kept(userId) }).catch(() => undefined);
		if (!this.loaded) this.updating = false; // nothing could be shown
	}

	/** The vault asks first (unlock, or this device was revoked): what the copy showed comes off the screen. */
	hideCopy() {
		if (this.served) return;
		this.loaded = false;
		this.updating = false;
	}

	async start(userId: string, rows = this.fetch()) {
		try {
			await this.load(userId, { rows });
		} finally {
			this.updating = false;
		}
		this.subscribe(); // live sync with other open devices and tabs
		void import('../subscribe.js').then((m) => m.refreshStale()); // calendar subscriptions, in the background
	}

	/** True while `convert` rewrites the user's text on the server. */
	converting = $state(false);

	/**
	 * Rewrites every text column on the server: `seal` encrypts what is still plain (turning
	 * encryption on, or finishing it); `open` decrypts it all back (turning it off); `rotate` opens it with the old key too and seals it again with the new one (plain text never leaves the browser). Each page of
	 * rows is read and written inside the save queue, so a user's own edits can't be overwritten
	 * by an older copy. Returns how many rows couldn't be decrypted and were left alone (`open` and `rotate`).
	 * ponytail: commits older than the 200 shown are only reached when this runs, not on every load.
	 */
	async convert(mode: 'seal' | 'open' | 'rotate'): Promise<number> {
		const key = vault.key;
		if (!key || this.converting) return 0;
		this.converting = true;
		let unreadable = 0;
		try {
			for (const table of Object.keys(FIELDS) as Table[]) {
				for (let from = 0, more = true; more; from += 1000) {
					const { error } = await this.save(
						() => {},
						async () => {
							// PostgREST returns at most 1000 rows, so go a page at a time
							const page = await supabase.from(table).select('*').order('id').range(from, from + 999);
							if (page.error) return page;
							const rows = page.data as unknown as Rec[];
							more = rows.length === 1000;
							const out: Rec[] = [];
							for (const r of rows) {
								if (mode === 'seal') {
									if (FIELDS[table].some((f) => typeof r[f] === 'string' && !isSealed(r[f]))) out.push(await sealRow(key, this.userId, table, r));
								} else if (mode === 'rotate') {
									// a row that already opens with the new key alone is done (this is what makes a resumed rotation quick)
									if (!FIELDS[table].some((f) => isSealed(r[f]))) continue;
									const mine = await openRow(key, this.userId, table, r);
									if (!FIELDS[table].some((f) => mine[f] === UNREADABLE)) continue;
									const o = await openRow(vault.keys!, this.userId, table, r);
									if (FIELDS[table].some((f) => o[f] === UNREADABLE)) unreadable++;
									else out.push(await sealRow(key, this.userId, table, o));
								} else if (FIELDS[table].some((f) => isSealed(r[f]))) {
									const o = await openRow(key, this.userId, table, r);
									if (FIELDS[table].some((f) => o[f] === UNREADABLE)) unreadable++;
									else out.push(o);
								}
							}
							for (let i = 0; i < out.length; i += 200) {
								const w = await supabase.from(table).upsert(out.slice(i, i + 200) as never);
								if (w.error) return w;
							}
							return { error: null };
						}
					);
					if (error) throw new Error(error);
				}
			}
		} finally {
			this.converting = false;
		}
		return unreadable;
	}

	/**
	 * A commit for the change log. Its hash chains to the previous one like git's:
	 * SHA-1 of (parent hash, message, time). `item` is null when the item is gone afterwards.
	 */
	private makeCommit(message: string, item: string | null): Row<'commits'> {
		const at = new Date().toISOString();
		const parent = this.commits[0]?.hash ?? null;
		return {
			id: crypto.randomUUID(),
			user_id: this.userId,
			workspace_id: this.workspaceId,
			// with encryption on, an unstored random salt keeps the hash from confirming a guessed message
			hash: sha1(`${parent ?? ''}\n${message}\n${at}${vault.key ? `\n${crypto.randomUUID()}` : ''}`),
			parent_hash: parent,
			message: message.slice(0, 300),
			item_id: item,
			at
		};
	}

	/** A row (or a partial patch) as the server should store it: with encryption on, its text columns are encrypted. */
	private async out<T extends object>(table: Table, row: T): Promise<T> {
		return vault.key ? sealRow(vault.key, this.userId, table, row) : row;
	}

	private async outAll<T extends object>(table: Table, rows: T[]): Promise<T[]> {
		return Promise.all(rows.map((r) => this.out(table, r)));
	}

	/**
	 * `log` records the change in the commit log, saved right after the change itself. Resolves to
	 * the error, if any, as the user should read it (a broken ground rule says which).
	 */
	private async save(
		apply: () => void,
		send: () => PromiseLike<{ error: { message: string } | null }>,
		log?: { message: string; item?: string | null }
	): Promise<{ error: string | null }> {
		this.error = '';
		this.pending++;
		this.writes++;
		apply();
		let step = send;
		if (log) {
			const row = this.makeCommit(log.message, log.item ?? null);
			this.commits = [row, ...this.commits].slice(0, 200);
			step = async () => {
				const r = await send();
				return r.error ? r : supabase.from('commits').insert(await this.out('commits', row));
			};
		}
		// Saves reach the server one at a time, in the order they were made, so a row is never
		// written before the row it references (e.g. ticking an item right after adding it).
		const run = this.queue.then(step);
		this.queue = run.then(
			() => undefined,
			() => undefined
		);
		const raw = await run.then(
			(r) => r.error?.message ?? null,
			(e: unknown) => (e instanceof Error ? e.message : String(e))
		);
		const error = raw && (ruleMessage(raw) ?? raw);
		try {
			if (error) {
				this.error = error;
				// the server copy is the truth; if it can't be read now, the next refresh tries again
				await this.load(this.userId, { force: true }).catch(() => this.refresh()); // everything again once saves settle
			}
		} finally {
			this.pending--;
			if (this.stale) this.refresh([]); // the tables already asked for
		}
		return { error };
	}

	// ---- Live sync -------------------------------------------------------------------------
	// Any change to the user's rows (from another device or tab) triggers a refetch. With a
	// few hundred rows a full reload is cheap and can't drift, unlike merging events by hand.
	// A refresh waits while local saves are in flight, so it never undoes an optimistic change.
	private pending = 0;
	/** Counts local changes, so a refresh can tell it was overtaken by one. */
	private writes = 0;
	private queue: Promise<unknown> = Promise.resolve();
	private stale = false;
	/** The tables to reload at the next refresh; `all` when what changed isn't known. */
	private dirty: Set<string> | 'all' = new Set();
	private timer: ReturnType<typeof setTimeout> | undefined;
	private channel: ReturnType<typeof supabase.channel> | undefined;

	/**
	 * Refetch soon (debounced), once no local save is in flight. `tables`: what changed, as live sync names it; without
	 * it (the tab coming back, a reconnect) everything, since what changed meanwhile isn't known.
	 */
	refresh(tables?: Iterable<string>) {
		if (!tables) this.dirty = 'all';
		else if (this.dirty !== 'all') for (const t of tables) this.dirty.add(t);
		this.stale = true;
		if (this.pending) return;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			if (this.pending) return;
			this.stale = false;
			const only = this.dirty === 'all' ? undefined : this.dirty;
			this.dirty = new Set();
			if (only && !only.size) return;
			this.load(this.userId, { only }).catch(() => {
				this.stale = true;
				this.dirty = 'all'; // what that load missed isn't known any more
			});
		}, 250);
	}

	/** Start listening for changes to this user's rows. Safe to call repeatedly. */
	subscribe() {
		if (this.channel) return;
		const tables = ['projects', 'items', 'logs', 'availability', 'day_overrides', 'pins', 'calendars', 'busy_blocks', 'study', 'deps', 'skips', 'commits', 'layouts', 'labels', 'item_labels', 'project_labels'] as const;
		let ch = supabase.channel(`sync:${this.userId}`);
		for (const table of tables) {
			ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, (e) => {
				// Deletes skip RLS and may carry only primary keys; ignore ones that name someone else's rows.
				const r = { ...(e.old as Rec), ...(e.new as Rec) } as { user_id?: string; workspace_id?: string };
				if (r.workspace_id ? r.workspace_id === this.workspaceId : !r.user_id || r.user_id === this.userId) this.refresh([table]);
			});
		}
		let first = true;
		this.channel = ch.subscribe((status) => {
			if (status !== 'SUBSCRIBED') return;
			// Reconnected after a drop: catch up on anything missed. (The first join needs nothing.)
			if (!first) this.refresh();
			first = false;
		});
	}

	unsubscribe() {
		if (this.channel) supabase.removeChannel(this.channel);
		this.channel = undefined;
	}

	/** Pass `id` to reference the project right away (e.g. its first item). */
	/** New projects; one with `parent_id` sits inside that project. */
	addProjects(inputs: { id?: string; code: string; name: string; color?: string; note?: string | null; parent_id?: string | null }[]) {
		const rows = inputs.map((c, i) => ({
			...c,
			parent_id: c.parent_id ?? null,
			code: c.code.slice(0, PROJECT_LIMITS.code), // the database's limits (imports can be longer than the form allows)
			name: c.name.slice(0, PROJECT_LIMITS.name),
			note: c.note?.trim().slice(0, PROJECT_LIMITS.note) || null,
			id: c.id ?? crypto.randomUUID(),
			user_id: this.userId,
			workspace_id: this.workspaceId,
			color: c.color ?? PALETTE[(this.projects.length + i) % PALETTE.length],
			archived: false,
			former_codes: [] as string[],
			created_at: new Date().toISOString()
		}));
		return this.save(
			() => (this.projects = [...this.projects, ...rows]),
			async () => supabase.from('projects').insert(await this.outAll('projects', rows))
		);
	}

	/** Change a project's code, name, colour, note, parent or archived state. */
	updateProject(id: string, patch: Partial<Pick<Row<'projects'>, 'code' | 'name' | 'color' | 'note' | 'archived' | 'parent_id'>>) {
		const clean = { ...patch };
		if (clean.code !== undefined) clean.code = clean.code.trim().slice(0, PROJECT_LIMITS.code);
		if (clean.name !== undefined) clean.name = clean.name.slice(0, PROJECT_LIMITS.name);
		if (clean.note !== undefined) clean.note = clean.note?.trim().slice(0, PROJECT_LIMITS.note) || null;
		const code = clean.code ?? this.projectById.get(id)?.code ?? '';
		return this.save(
			() => (this.projects = this.projects.map((p) => (p.id === id ? { ...p, ...clean } : p))),
			async () => supabase.from('projects').update(await this.out('projects', clean)).eq('id', id),
			{ message: `${'archived' in clean ? (clean.archived ? 'archive' : 'restore') : 'edit'} project: ${code}` }
		);
	}

	/** Put an item or a project away (out of the plan and every view, with everything inside it), or bring it back. */
	setArchived(id: string, on: boolean) {
		return this.projectById.has(id) ? this.updateProject(id, { archived: on }) : this.updateItem(id, { archived: on });
	}

	/** Replace the labels put on an item or a project itself. */
	setLabels(owner: { item: string } | { project: string }, picks: LabelPick[]) {
		const isItem = 'item' in owner;
		const id = isItem ? owner.item : owner.project;
		const list = picks.filter((p, i) => this.labelById.has(p.label_id) && picks.findIndex((q) => q.label_id === p.label_id) === i).slice(0, MAX_LABELS);
		const keep = list.map((p) => p.label_id);
		const name = isItem ? (this.ticketById.get(id)?.title ?? '') : (this.projectById.get(id)?.code ?? '');
		return this.save(
			() => {
				if (isItem) this.itemLabels = [...this.itemLabels.filter((l) => l.item_id !== id), ...list.map((p) => ({ ...p, item_id: id, workspace_id: this.workspaceId }))];
				else this.projectLabels = [...this.projectLabels.filter((l) => l.project_id !== id), ...list.map((p) => ({ ...p, project_id: id, workspace_id: this.workspaceId }))];
			},
			async () => {
				// what is no longer on it goes, then what is on it is written (new ones added, cascade switches kept)
				const others = `(${keep.join(',')})`;
				const ws = this.workspaceId;
				if (isItem) {
					const r = await (keep.length ? supabase.from('item_labels').delete().eq('item_id', id).not('label_id', 'in', others) : supabase.from('item_labels').delete().eq('item_id', id));
					return r.error || !list.length ? r : supabase.from('item_labels').upsert(list.map((p) => ({ ...p, item_id: id, workspace_id: ws })));
				}
				const r = await (keep.length ? supabase.from('project_labels').delete().eq('project_id', id).not('label_id', 'in', others) : supabase.from('project_labels').delete().eq('project_id', id));
				return r.error || !list.length ? r : supabase.from('project_labels').upsert(list.map((p) => ({ ...p, project_id: id, workspace_id: ws })));
			},
			{ message: `labels: ${name}`, item: isItem ? id : null }
		);
	}

	/** Make a label of the user's own; returns its id right away. */
	addLabel(input: { name: string; color: string; note?: string | null }): string {
		const row: Row<'labels'> = {
			id: crypto.randomUUID(),
			workspace_id: this.workspaceId,
			key: null,
			name: input.name.trim().slice(0, LABEL_LIMITS.name),
			color: input.color,
			note: input.note?.trim().slice(0, LABEL_LIMITS.note) || null,
			created_at: new Date().toISOString()
		};
		void this.save(
			() => (this.labels = [...this.labels, row]),
			async () => supabase.from('labels').insert(await this.out('labels', row)),
			{ message: `add label: ${row.name}` }
		);
		return row.id;
	}

	/** Recolour a label or change its note; a label of the user's own can also be renamed. */
	updateLabel(id: string, patch: Partial<Pick<Row<'labels'>, 'name' | 'color' | 'note'>>) {
		const was = this.labelById.get(id);
		const clean = { ...patch };
		if (was?.key) delete clean.name; // a built-in label's name comes from the app
		else if (clean.name !== undefined) clean.name = (clean.name ?? '').trim().slice(0, LABEL_LIMITS.name);
		if (clean.note !== undefined) clean.note = clean.note?.trim().slice(0, LABEL_LIMITS.note) || null;
		return this.save(
			() => (this.labels = this.labels.map((l) => (l.id === id ? { ...l, ...clean } : l))),
			async () => supabase.from('labels').update(await this.out('labels', clean)).eq('id', id),
			{ message: `edit label: ${was?.name ?? was?.key ?? ''}` }
		);
	}

	/** Remove items and everything that hangs off them, as the database's cascades do. */
	private drop(gone: Set<string>) {
		this.tickets = this.tickets.filter((i) => !gone.has(i.id));
		this.logs = this.logs.filter((l) => !gone.has(l.item_id));
		this.pins = this.pins.filter((p) => !gone.has(p.item_id));
		this.skips = this.skips.filter((s) => !gone.has(s.item_id));
		this.deps = this.deps.filter((d) => !gone.has(waiter(d)) && !gone.has(target(d)));
		this.itemLabels = this.itemLabels.filter((l) => !gone.has(l.item_id));
		// the log keeps its entries; they just no longer point at an item
		this.commits = this.commits.map((c) => (c.item_id && gone.has(c.item_id) ? { ...c, item_id: null } : c));
		if (gone.has(this.study.item_id ?? '')) this.study.item_id = null;
	}

	addItems(inputs: ItemInput[]) {
		const rows: Ticket[] = inputs.map((i) => ({
			id: i.id ?? crypto.randomUUID(),
			project_id: i.project_id,
			due_at: i.due_at,
			est_minutes: i.est_minutes,
			difficulty: i.difficulty,
			status: i.status ?? 'todo',
			priority: i.priority ?? 3,
			title: i.title.slice(0, 300), // the database's limits
			notes: i.notes?.slice(0, 10000) ?? null,
			parent_id: i.parent_id ?? null,
			unblocked: false,
			archived: false,
			user_id: this.userId,
			workspace_id: this.workspaceId,
			done_at: null,
			created_at: new Date().toISOString()
		}));
		const kindLabel = (k: Kind | null | undefined): LabelPick[] => {
			const l = k && this.builtin(k);
			return l ? [{ label_id: l.id, cascade: true }] : [];
		};
		const tagged: Row<'item_labels'>[] = inputs.flatMap((i, n) =>
			[...kindLabel(i.kind), ...(i.labels ?? [])]
				.filter((p, k, all) => this.labelById.has(p.label_id) && all.findIndex((q) => q.label_id === p.label_id) === k)
				.slice(0, MAX_LABELS)
				.map((p) => ({ ...p, item_id: rows[n].id, workspace_id: this.workspaceId }))
		);
		return this.save(
			() => {
				this.tickets = [...this.tickets, ...rows];
				this.itemLabels = [...this.itemLabels, ...tagged];
			},
			async () => {
				const r = await supabase.from('items').insert(await this.outAll('items', rows));
				return r.error || !tagged.length ? r : supabase.from('item_labels').insert(tagged);
			},
			rows.length ? { message: `add: ${rows.length === 1 ? rows[0].title : `${rows.length} items`}`, item: rows.length === 1 ? rows[0].id : null } : undefined
		);
	}

	/**
	 * The database keeps the ground rules (status and done_at agree, closing an item closes what is
	 * inside it, an open item reopens the one it is in); they are mirrored here so the screen doesn't wait.
	 */
	updateItem(id: string, patch: Partial<Ticket>) {
		const it = this.ticketById.get(id);
		const title = it?.title ?? '';
		const verb = 'archived' in patch ? (patch.archived ? 'archive' : 'restore') : patch.done_at || patch.status === 'done' ? 'done' : (patch.done_at === null || (it?.status === 'done' && patch.status)) && Object.keys(patch).length === 1 ? 'reopen' : 'edit';
		patch = this.agree(it, patch);
		const { closes, reopens } = this.reach(it, patch);
		return this.save(
			() => {
				// a new deadline, size or difficulty plans it afresh; a new title or notes leave it where it was
				if (['due_at', 'est_minutes', 'difficulty'].some((k) => k in patch)) this.forget(id);
				const done = { status: 'done' as const, done_at: patch.done_at ?? null };
				const open = { status: 'todo' as const, done_at: null };
				// what is inside it goes to its new project with it
				const moves = 'project_id' in patch ? new Set(this.ws.subtree(id)) : null;
				const move = { project_id: patch.project_id ?? null };
				this.tickets = this.tickets.map((i) => {
					if (i.id === id) return { ...i, ...patch };
					if (moves?.has(i.id)) i = { ...i, ...move };
					return closes?.has(i.id) && !i.done_at ? { ...i, ...done } : reopens?.has(i.id) && i.done_at ? { ...i, ...open } : i;
				});
			},
			async () => supabase.from('items').update(await this.out('items', patch)).eq('id', id),
			{ message: `${verb}: ${title}`, item: id }
		);
	}

	/** status and done_at say the same thing: whichever one a change sets, the other follows. */
	private agree(it: Ticket | undefined, patch: Partial<Ticket>): Partial<Ticket> {
		if (patch.status && !('done_at' in patch)) return { ...patch, done_at: patch.status === 'done' ? (it?.done_at ?? new Date().toISOString()) : null };
		if ('done_at' in patch && !patch.status) return { ...patch, status: patch.done_at ? 'done' : it?.status === 'done' ? 'todo' : (it?.status ?? 'todo') };
		return patch;
	}

	/** The other items a change to an item closes (everything inside it) or reopens (the items it sits in). */
	private reach(it: Ticket | undefined, patch: Partial<Ticket>) {
		return {
			closes: it && patch.done_at && !it.done_at ? new Set(this.ws.subtree(it.id)) : null,
			reopens: it && patch.done_at === null ? new Set(this.ancestors(it)) : null
		};
	}

	/**
	 * Change an item, and return how to take the change back: it gets back what it had, and so does
	 * every item the change closed or reopened with it (reopening a parent leaves what is inside it closed).
	 */
	changeItem(id: string, patch: Partial<Ticket>): () => void {
		const it = this.ticketById.get(id);
		if (!it) return () => {};
		const full = this.agree(it, patch);
		const { closes, reopens } = this.reach(it, full);
		const before = Object.fromEntries(Object.keys(full).map((k) => [k, it[k as keyof Ticket]])) as Partial<Ticket>;
		const others = [...(closes ?? []), ...(reopens ?? [])]
			.map((x) => this.ticketById.get(x))
			.filter((t): t is Ticket => !!t && t.id !== id && !t.done_at === !!closes)
			.map((t) => ({ id: t.id, status: t.status, done_at: t.done_at }));
		void this.updateItem(id, full);
		return () => {
			void this.updateItem(id, before);
			for (const { id: o, ...was } of others) void this.updateItem(o, was);
		};
	}

	/** The items an item sits in, nearest first. */
	private ancestors(it: Ticket): string[] {
		const out: string[] = [];
		for (let p = it.parent_id; p && !out.includes(p); p = this.ticketById.get(p)?.parent_id ?? null) out.push(p);
		return out;
	}

	/** Why an item can't go inside `parent` (too deep, a loop); null if it can. `child` null: a new item. */
	canNest(child: string | null, parent: string): Rule | null {
		return this.ws.canNest(child, parent);
	}

	/** Split a piece off an item as a sub-item. The parent's hours become the sum of what is inside it (the database adds them up). */
	addSubtask(parentId: string, title: string, minutes: number): string | undefined {
		const parent = this.ticketById.get(parentId);
		if (!parent || this.canNest(null, parentId) || !(minutes > 0)) return;
		const child: Ticket = {
			id: crypto.randomUUID(),
			user_id: this.userId,
			workspace_id: this.workspaceId,
			project_id: parent.project_id,
			title: title.trim().slice(0, 300),
			due_at: parent.due_at,
			est_minutes: minutes,
			difficulty: parent.difficulty,
			notes: null,
			done_at: null,
			status: 'todo',
			priority: parent.priority,
			parent_id: parentId,
			unblocked: false,
			archived: false,
			created_at: new Date().toISOString()
		};
		void this.save(
			() => (this.tickets = [...this.tickets, child]),
			async () => supabase.from('items').insert(await this.out('items', child)),
			{ message: `add: ${child.title} in ${parent.title}`, item: child.id }
		);
		return child.id;
	}

	/** Why `from` can't wait on `on` (itself, what it sits in or holds, a loop); null if it can. Each is an item or a project. */
	canWait(from: string, on: string): Rule | null {
		return this.ws.canWait(from, on);
	}

	/** What `id` (an item or a project) waits on. */
	waitsOf(id: string): string[] {
		return (this.waitsByWaiter.get(id) ?? []).map(target);
	}

	/** The waits an item takes on from what it sits in (its parent items, then its project and those above), with where each comes from. */
	inheritedWaits(id: string): { on: string; from: string }[] {
		const out: { on: string; from: string }[] = [];
		let t = this.ticketById.get(id);
		let project = t?.project_id;
		for (let n = 0; t?.parent_id && n < 4; n++) {
			const up = this.ticketById.get(t.parent_id);
			if (!up) break;
			for (const on of this.waitsOf(up.id)) out.push({ on, from: up.id });
			project = up.project_id ?? project;
			t = up;
		}
		for (let p = this.projectById.get(project), n = 0; p && n < 4; p = this.projectById.get(p.parent_id), n++) {
			for (const on of this.waitsOf(p.id)) out.push({ on, from: p.id });
		}
		return out;
	}

	/**
	 * Projects `from` could wait on, in tree order: live ones the engine allows, not in `taken`. A
	 * draft (`from` null) can't wait on the project it is going into (`inProject`) or one above it.
	 */
	waitableProjects(from: string | null, taken: string[] = [], inProject?: string | null) {
		const refused = from ? this.ws.notWaitable(from) : new Set<string>();
		for (let p = this.projectById.get(inProject), n = 0; p && n < 4; p = this.projectById.get(p.parent_id), n++) refused.add(p.id);
		return projectTree(this.projects).filter(({ project: p }) => !p.archived && !taken.includes(p.id) && !refused.has(p.id));
	}

	/** An item's title or a project's path, for the change log. */
	nameOf(id: string): string {
		return this.ticketById.get(id)?.title ?? this.pathOf(id);
	}

	private depRow(from: string, on: string): Dep {
		return depRow(from, on, (id) => this.projectById.has(id), { user_id: this.userId, workspace_id: this.workspaceId });
	}

	private waits(from: string, on: string) {
		return this.deps.some((d) => waiter(d) === from && target(d) === on);
	}

	/** The project named `code` inside `parentId`, made if there isn't one. Returns its id. */
	subProject(parentId: string, code: string): string {
		const clean = code.trim().slice(0, PROJECT_LIMITS.code);
		const existing = this.projects.find((p) => p.parent_id === parentId && p.code.toLowerCase() === clean.toLowerCase());
		if (existing) return existing.id;
		const id = crypto.randomUUID();
		void this.addProjects([{ id, code: clean, name: clean, parent_id: parentId, color: this.projectById.get(parentId)?.color }]);
		return id;
	}

	/** The top-level project a project sits in (itself at the top). */
	rootOf(id: string | null | undefined): string | null {
		let p = this.projectById.get(id);
		for (let n = 0; p?.parent_id && n < 4; n++) p = this.projectById.get(p.parent_id) ?? p;
		return p?.id ?? null;
	}

	/** Each project's address under /organize/projects (projects.ts): its codes, or its id while the vault is on. */
	urls = $derived(projectPaths(this.projects, vault.status === 'on' || vault.status === 'locked'));
	projectHref(id: string): string {
		return `/organize/projects/${this.urls.get(id) ?? ''}`;
	}

	/** A project's path: its code after its parents' ("MATH 221/labs"). */
	pathOf(id: string | null | undefined): string {
		const parts: string[] = [];
		for (let p = this.projectById.get(id); p && parts.length < 4; p = this.projectById.get(p.parent_id)) parts.unshift(p.code);
		return parts.join('/');
	}

	// ---- Dependencies, skips ----------------------------------------------------------------

	/** `from` waits on `on`, each an item or a project: a merge. */
	addDep(from: string, on: string) {
		if (this.canWait(from, on) || this.waits(from, on)) return;
		const row = this.depRow(from, on);
		return this.save(
			() => {
				this.forgetWaiting(from);
				this.deps = [...this.deps, row];
			},
			() => supabase.from('deps').insert(row),
			{ message: `merge: ${this.nameOf(on)} into ${this.nameOf(from)}`, item: row.item_id ?? undefined }
		);
	}

	/** Many waits at once (an import), as one change in the log. Pairs are [item, waits for]. */
	addDeps(pairs: [string, string][]) {
		const fresh = pairs.filter(([a, b], i) => !this.canWait(a, b) && !this.waits(a, b) && pairs.findIndex(([x, y]) => x === a && y === b) === i);
		if (!fresh.length) return;
		const rows = fresh.map(([a, b]) => this.depRow(a, b));
		return this.save(
			() => (this.deps = [...this.deps, ...rows]),
			() => supabase.from('deps').insert(rows),
			{ message: `merge: ${rows.length} ${rows.length === 1 ? 'dependency' : 'dependencies'}` }
		);
	}

	removeDep(from: string, on: string) {
		const gone = this.deps.filter((d) => waiter(d) === from && target(d) === on).map((d) => d.id);
		if (!gone.length) return;
		return this.save(
			() => {
				this.forgetWaiting(from);
				this.deps = this.deps.filter((d) => !gone.includes(d.id));
			},
			() => supabase.from('deps').delete().in('id', gone),
			{ message: `unmerge: ${this.nameOf(on)} from ${this.nameOf(from)}`, item: this.ticketById.has(from) ? from : undefined }
		);
	}

	/** A change to what `id` waits on moves its work: let the planner place it afresh (a project: every item in it). */
	private forgetWaiting(id: string) {
		if (!this.projectById.has(id)) return this.forget(id);
		const inside = new Set(this.ws.projectSubtree(id));
		for (const t of this.tickets) if (inside.has(t.project_id ?? '')) this.forget(t.id);
	}

	/** Don't plan this item on this date; the planner works around it. */
	skip(item: string, date: string) {
		if (this.skips.some((s) => s.item_id === item && s.date === date)) return;
		const row: Row<'skips'> = { user_id: this.userId, workspace_id: this.workspaceId, item_id: item, date };
		return this.save(
			() => (this.skips = [...this.skips, row]),
			() => supabase.from('skips').insert(row),
			{ message: `skip: ${this.ticketById.get(item)?.title ?? ''} ${date}`, item }
		);
	}

	unskip(item: string, date: string) {
		return this.save(
			() => {
				this.forget(item); // put back: it comes back to that day
				this.skips = this.skips.filter((s) => !(s.item_id === item && s.date === date));
			},
			() => supabase.from('skips').delete().eq('item_id', item).eq('date', date)
		);
	}

	/** Work on an item even though what it waits on isn't done. */
	bringAlong(item: string, on = true) {
		return this.save(
			() => {
				this.forget(item);
				this.tickets = this.tickets.map((i) => (i.id === item ? { ...i, unblocked: on } : i));
			},
			() => supabase.from('items').update({ unblocked: on }).eq('id', item),
			{ message: `${on ? 'bring along' : 'wait for deps'}: ${this.ticketById.get(item)?.title ?? ''}`, item }
		);
	}

	async signOut() {
		this.unsubscribe();
		this.loaded = false; // the next account must not see this one's data while its own loads
		await Promise.all([vault.forget(), copy.clear()]); // this browser forgets the key and the data
		await supabase.auth.signOut();
	}

	/** Signs out every device: each is flagged as revoked, and every session on the server ends. */
	async signOutEverywhere() {
		await vault.revokeAll();
		this.unsubscribe();
		this.loaded = false;
		await Promise.all([vault.forget(), copy.clear()]);
		await supabase.auth.signOut({ scope: 'global' });
	}

	/** Re-encrypts every row under the new key (after `vault.beginRotation`), then lets the old one go. Also resumes a rotation that was cut short. */
	async finishRotation() {
		if (this.converting) return; // the next load picks it up
		await this.convert('rotate');
		await vault.endRotation();
	}

	deleteItem(id: string) {
		const it = this.ticketById.get(id);
		return this.save(
			() => this.drop(new Set(this.ws.subtree(id))), // everything inside it goes with it
			() => supabase.from('items').delete().eq('id', id),
			{ message: `delete: ${it?.title ?? ''}` }
		);
	}

	/** What deleting these items, projects and labels takes with it (sub-projects, items, logs, waits, labels put on them). */
	removalOf(roots: Roots): Removal<AppData> {
		return takeOut<AppData>(this, roots);
	}

	/** Delete what `removalOf` found, at once and as the database's cascades will. Built-in labels never go. */
	remove(r: Removal<AppData>) {
		const projects = new Set(r.projects.map((p) => p.id));
		const labels = new Set(r.labels.filter((l) => !l.key).map((l) => l.id));
		const ids = { ...r.roots, labels: r.roots.labels.filter((id) => labels.has(id)) };
		const name = r.projects[0]?.code ?? r.items[0]?.title ?? r.labels[0]?.name ?? '';
		return this.save(
			() => {
				this.projects = this.projects.filter((p) => !projects.has(p.id));
				this.drop(new Set(r.items.map((i) => i.id)));
				this.deps = this.deps.filter((d) => !projects.has(waiter(d)) && !projects.has(target(d)));
				this.projectLabels = this.projectLabels.filter((l) => !projects.has(l.project_id) && !labels.has(l.label_id));
				this.itemLabels = this.itemLabels.filter((l) => !labels.has(l.label_id));
				this.labels = this.labels.filter((l) => !labels.has(l.id));
			},
			async () => {
				for (const [table, list] of [['labels', ids.labels], ['projects', ids.projects], ['items', ids.items]] as const) {
					if (!list.length) continue;
					const res = await supabase.from(table).delete().in('id', list);
					if (res.error) return res;
				}
				return OK;
			},
			{ message: `delete: ${name}` }
		);
	}

	/** Put back what `remove` took, in the order the database needs (what is pointed at before what points at it). */
	restore(r: Removal<AppData>) {
		const first = r.projects[0] ?? r.items[0] ?? r.labels[0];
		if (!first || this.projectById.has(first.id) || this.ticketById.has(first.id) || this.labelById.has(first.id)) return; // nothing to restore, or already back
		const back = new Set([...r.projects, ...r.items, ...r.labels].map((x) => x.id));
		const here = (id: string) => back.has(id) || this.ticketById.has(id) || this.projectById.has(id) || this.labelById.has(id);
		// a wait on something deleted since can't come back, nor a label deleted since
		const deps = r.deps.filter((d) => here(waiter(d)) && here(target(d)));
		const itemLabels = r.itemLabels.filter((l) => here(l.label_id) && here(l.item_id));
		const projectLabels = r.projectLabels.filter((l) => here(l.label_id) && here(l.project_id));
		const name = r.projects[0]?.code ?? r.items[0]?.title ?? r.labels[0]?.name ?? '';
		return this.save(
			() => {
				this.labels = [...this.labels, ...r.labels];
				this.projects = [...this.projects, ...r.projects];
				this.tickets = [...this.tickets, ...r.items];
				this.logs = [...this.logs, ...r.logs];
				this.pins = [...this.pins, ...r.pins];
				this.skips = [...this.skips, ...r.skips];
				this.deps = [...this.deps, ...deps];
				this.itemLabels = [...this.itemLabels, ...itemLabels];
				this.projectLabels = [...this.projectLabels, ...projectLabels];
			},
			async () => {
				const steps = [
					async () => (r.labels.length ? supabase.from('labels').insert(await this.outAll('labels', r.labels)) : OK),
					// parents first: the tree guard checks each new row against the ones already in
					async () => (r.projects.length ? supabase.from('projects').insert(await this.outAll('projects', r.projects)) : OK),
					async () => (projectLabels.length ? supabase.from('project_labels').insert(projectLabels) : OK),
					async () => (r.items.length ? supabase.from('items').insert(await this.outAll('items', r.items)) : OK),
					async () => (r.logs.length ? supabase.from('logs').insert(r.logs) : OK),
					async () => (r.pins.length ? supabase.from('pins').insert(r.pins) : OK),
					async () => (r.skips.length ? supabase.from('skips').insert(r.skips) : OK),
					async () => (deps.length ? supabase.from('deps').insert(deps) : OK),
					async () => (itemLabels.length ? supabase.from('item_labels').insert(itemLabels) : OK)
				];
				for (const step of steps) {
					const res = await step();
					if (res.error) return res;
				}
				return OK;
			},
			{ message: `restore: ${name}`, item: r.items[0]?.id }
		);
	}

	/**
	 * Move a session of an item to another day and pin it there. A pinned session moves its pin;
	 * a planned one becomes a new pin (on the same day: "pin here"). Pins for the same item and day merge.
	 */
	pinSession(itemId: string, from: string, to: string, minutes: number, wasPinned: boolean) {
		if (from === to && wasPinned) return;
		const target = this.pins.find((p) => p.item_id === itemId && p.date === to);
		const row: Row<'pins'> = {
			user_id: this.userId,
			workspace_id: this.workspaceId,
			item_id: itemId,
			date: to,
			minutes: Math.min(1440, (target?.minutes ?? 0) + minutes),
			created_at: new Date().toISOString()
		};
		return this.save(
			() => {
				// the session that was moved is no longer on its old day; the rest of the plan stays put
				if (!wasPinned) this.prev = this.prev.map((c) => (c.item_id === itemId && c.date === from ? { ...c, minutes: Math.max(0, c.minutes - minutes) } : c));
				this.pins = [
					...this.pins.filter((p) => !(p.item_id === itemId && (p.date === to || (wasPinned && p.date === from)))),
					row
				];
			},
			async () => {
				if (wasPinned) {
					const r = await supabase.from('pins').delete().eq('item_id', itemId).eq('date', from);
					if (r.error) return r;
				}
				return supabase.from('pins').upsert(row);
			},
			{ message: `move: ${this.ticketById.get(itemId)?.title ?? ''} to ${to}`, item: itemId }
		);
	}

	/** Where these items' sessions are right now (see `setPlacement`). */
	placement(ids: string[]): Placement {
		return { ids, pins: this.pins.filter((p) => ids.includes(p.item_id)), prev: this.prev.filter((c) => ids.includes(c.item_id)) };
	}

	/** Put these items' sessions back where `placement` saw them: the undo and redo of a move. */
	setPlacement(at: Placement) {
		const ids = new Set(at.ids);
		return this.save(
			() => {
				this.pins = [...this.pins.filter((p) => !ids.has(p.item_id)), ...at.pins];
				this.prev = [...this.prev.filter((c) => !ids.has(c.item_id)), ...at.prev];
			},
			async () => {
				const r = await supabase.from('pins').delete().in('item_id', at.ids);
				return r.error || !at.pins.length ? r : supabase.from('pins').insert(at.pins);
			}
		);
	}

	/**
	 * Save a calendar's busy time. With `replaceId`, the calendar's busy days are replaced
	 * (a re-upload or a refreshed subscription); otherwise a new calendar is added.
	 */
	saveCalendar(
		cal: { name: string; url_sealed: string | null; provider?: 'google'; enabled?: boolean },
		byDate: Record<string, number>,
		replaceId?: string
	) {
		const id = replaceId ?? crypto.randomUUID();
		const now = new Date().toISOString();
		const prev = this.calendars.find((c) => c.id === id);
		const name = cal.name.slice(0, 200);
		const provider = cal.provider ?? null;
		// the plaintext address is never written again; saving clears a legacy one
		const row: Row<'calendars'> = prev
			? { ...prev, name, url: null, url_sealed: cal.url_sealed, provider, synced_at: now }
			: { id, user_id: this.userId, name, url: null, url_sealed: cal.url_sealed, provider, enabled: cal.enabled ?? true, synced_at: now, created_at: now };
		const blocks: Row<'busy_blocks'>[] = Object.entries(byDate).map(([date, minutes]) => ({
			user_id: this.userId,
			calendar_id: id,
			date,
			minutes
		}));
		return this.save(
			() => {
				this.calendars = [...this.calendars.filter((c) => c.id !== id), row];
				this.busyBlocks = [...this.busyBlocks.filter((b) => b.calendar_id !== id), ...blocks];
			},
			async () => {
				const c = await supabase.from('calendars').upsert(await this.out('calendars', row));
				if (c.error) return c;
				const d = await supabase.from('busy_blocks').delete().eq('calendar_id', id);
				if (d.error) return d;
				return blocks.length ? supabase.from('busy_blocks').insert(blocks) : d;
			}
		);
	}

	/** Turn a calendar's busy time on or off without deleting it. */
	setCalendarEnabled(id: string, enabled: boolean) {
		return this.save(
			() => (this.calendars = this.calendars.map((c) => (c.id === id ? { ...c, enabled } : c))),
			() => supabase.from('calendars').update({ enabled }).eq('id', id)
		);
	}

	removeCalendar(id: string) {
		return this.save(
			() => {
				this.calendars = this.calendars.filter((c) => c.id !== id);
				this.busyBlocks = this.busyBlocks.filter((b) => b.calendar_id !== id);
			},
			() => supabase.from('calendars').delete().eq('id', id)
		);
	}

	/** Release a pin; the planner places that time again. */
	unpin(itemId: string, date: string) {
		return this.save(
			() => (this.pins = this.pins.filter((p) => !(p.item_id === itemId && p.date === date))),
			() => supabase.from('pins').delete().eq('item_id', itemId).eq('date', date)
		);
	}

	/** Record study time on an item; the plan shrinks by that much. */
	logWork(itemId: string, minutes: number, date = this.today): string {
		const row: Row<'logs'> = {
			id: crypto.randomUUID(),
			user_id: this.userId,
			workspace_id: this.workspaceId,
			item_id: itemId,
			date,
			minutes,
			created_at: new Date().toISOString()
		};
		void this.save(
			() => (this.logs = [...this.logs, row]),
			() => supabase.from('logs').insert(row),
			{ message: `push: ${fmtMinutes(minutes)} ${this.ticketById.get(itemId)?.title ?? ''}`, item: itemId }
		);
		return row.id; // so the caller can offer an undo
	}

	/**
	 * Apply a study-timer step (start, pause, a phase ending…). The study time it records keeps
	 * the run's id, so when two devices both see a run end, it is logged once.
	 */
	setStudy(step: Step) {
		const next: Study = { ...this.study, ...step.patch };
		const log: Row<'logs'> | undefined = step.log && {
			...step.log,
			user_id: this.userId,
			workspace_id: this.workspaceId,
			created_at: new Date().toISOString()
		};
		return this.save(
			() => {
				this.study = next;
				if (log && !this.logs.some((l) => l.id === log.id)) this.logs = [...this.logs, log];
			},
			async () => {
				if (log) {
					const r = await supabase.from('logs').upsert(log, { onConflict: 'id', ignoreDuplicates: true });
					if (r.error) return r;
				}
				return supabase.from('study').upsert({ ...next, user_id: this.userId });
			}
		);
	}

	/** Save how Today is arranged on this kind of device (once per change, never while dragging). */
	setLayout(device: 'desktop' | 'phone', list: unknown[]) {
		return this.save(
			() => (this.layouts = { ...this.layouts, [device]: list }),
			() => supabase.from('layouts').upsert(device === 'desktop' ? { user_id: this.userId, desktop: list as Json } : { user_id: this.userId, phone: list as Json })
		);
	}

	unlog(id: string) {
		return this.save(
			() => (this.logs = this.logs.filter((l) => l.id !== id)),
			() => supabase.from('logs').delete().eq('id', id)
		);
	}

	/** Daily minutes for a weekday (0 = Sunday). */
	setAvailability(weekday: number, minutes: number) {
		const row = { user_id: this.userId, weekday, minutes };
		return this.save(
			() =>
				(this.availability = [...this.availability.filter((a) => a.weekday !== weekday), row]),
			() => supabase.from('availability').upsert(row)
		);
	}

	/** Minutes for one specific date, or null to go back to the weekday's value. */
	setOverride(date: string, minutes: number | null) {
		const rest = this.overrides.filter((o) => o.date !== date);
		if (minutes === null) {
			return this.save(
				() => (this.overrides = rest),
				() => supabase.from('day_overrides').delete().eq('date', date)
			);
		}
		const row = { user_id: this.userId, date, minutes };
		return this.save(
			() => (this.overrides = [...rest, row]),
			() => supabase.from('day_overrides').upsert(row)
		);
	}
}

export const data = new AppData();

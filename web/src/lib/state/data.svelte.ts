import { plan as computePlan } from '../engine/index.js';
import { localDate } from '../date.js';
import { supabase, type Row } from '../supabase.js';
import { buildPlanInput } from './plan-input.js';
import { DEFAULT_STUDY, type Step, type Study } from '../timer.js';

/**
 * Course inks (Graphite), assigned in order so neighbours are easy to tell apart. Muted-vivid so
 * they read on both themes; the signal lime, the status green/amber/red and greys (which read as
 * "other work" on the deadline runways) are deliberately absent.
 */
const PALETTE = ['#6E8BFF', '#F07AB0', '#3CC8C8', '#B18CFF', '#59B8F5', '#FF8A65', '#D9C27A'];

type Item = Row<'items'>;
export type ItemInput = Pick<
	Item,
	'course_id' | 'kind' | 'title' | 'due_at' | 'est_minutes' | 'difficulty'
> & { notes?: string | null; id?: string };

/**
 * All of the signed-in user's data, loaded once. Writes update the UI first and
 * save in the background; a failed save sets `error` and reloads from the server.
 */
class AppData {
	userId = '';
	courses = $state<Row<'courses'>[]>([]);
	items = $state<Item[]>([]);
	logs = $state<Row<'logs'>[]>([]);
	availability = $state<Row<'availability'>[]>([]);
	overrides = $state<Row<'day_overrides'>[]>([]);
	/** Study time placed on a day by hand; the planner works around it. */
	pins = $state<Row<'pins'>[]>([]);
	/** Imported calendars and their busy minutes per day. */
	calendars = $state<Row<'calendars'>[]>([]);
	busyBlocks = $state<Row<'busy_blocks'>[]>([]);
	/** The study timer: method and running state, shared by all your devices. */
	study = $state<Study>({ ...DEFAULT_STUDY, run_id: crypto.randomUUID() });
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

	/** Recomputed in WASM whenever any of the above changes. */
	plan = $derived(computePlan(buildPlanInput(this, this.today)));

	courseById = $derived(new Map(this.courses.map((c) => [c.id, c])));
	itemById = $derived(new Map(this.items.map((i) => [i.id, i])));
	/** Total minutes logged per item, for progress. */
	loggedByItem = $derived(
		this.logs.reduce((m, l) => m.set(l.item_id, (m.get(l.item_id) ?? 0) + l.minutes), new Map<string, number>())
	);

	/**
	 * Fetch everything. A background refresh discards its result if a local change happened
	 * while it was in flight (the server copy would be older than the screen) and tries again;
	 * `force` is for recovering from a failed save, where the server copy is the truth.
	 */
	async load(userId = this.userId, { force = false } = {}) {
		this.userId = userId;
		const writesAtStart = this.writes;
		// ponytail: PostgREST caps a response at 1000 rows; page `logs` if one user ever reaches that.
		const res = await Promise.all([
			supabase.from('courses').select('*'),
			supabase.from('items').select('*'),
			supabase.from('logs').select('*'),
			supabase.from('availability').select('*'),
			supabase.from('day_overrides').select('*'),
			supabase.from('pins').select('*'),
			supabase.from('calendars').select('*').order('created_at'),
			supabase.from('busy_blocks').select('*'),
			supabase.from('study').select('*').maybeSingle()
		]);
		const failed = res.find((r) => r.error);
		if (failed?.error) throw new Error(failed.error.message);
		if (!force && (this.writes !== writesAtStart || this.pending)) {
			this.refresh();
			return;
		}
		[this.courses, this.items, this.logs, this.availability, this.overrides, this.pins] = [
			res[0].data ?? [],
			res[1].data ?? [],
			res[2].data ?? [],
			res[3].data ?? [],
			res[4].data ?? [],
			res[5].data ?? []
		];
		this.calendars = res[6].data ?? [];
		this.busyBlocks = res[7].data ?? [];
		this.study = (res[8].data as Study | null) ?? { ...DEFAULT_STUDY, run_id: crypto.randomUUID() };
		this.today = localDate();
	}

	private async save(apply: () => void, send: () => PromiseLike<{ error: { message: string } | null }>) {
		this.error = '';
		this.pending++;
		this.writes++;
		apply();
		// Saves reach the server one at a time, in the order they were made, so a row is never
		// written before the row it references (e.g. ticking an item right after adding it).
		const run = this.queue.then(send);
		this.queue = run.then(
			() => undefined,
			() => undefined
		);
		try {
			const { error } = await run;
			if (error) {
				this.error = error.message;
				await this.load(this.userId, { force: true });
			}
		} finally {
			this.pending--;
			if (this.stale) this.refresh();
		}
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
	private timer: ReturnType<typeof setTimeout> | undefined;
	private channel: ReturnType<typeof supabase.channel> | undefined;

	/** Refetch soon (debounced), once no local save is in flight. */
	refresh() {
		this.stale = true;
		if (this.pending) return;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			if (this.pending) return;
			this.stale = false;
			this.load().catch(() => (this.stale = true));
		}, 250);
	}

	/** Start listening for changes to this user's rows. Safe to call repeatedly. */
	subscribe() {
		if (this.channel) return;
		const tables = ['courses', 'items', 'logs', 'availability', 'day_overrides', 'pins', 'calendars', 'busy_blocks', 'study'] as const;
		let ch = supabase.channel(`sync:${this.userId}`);
		for (const table of tables) {
			ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, (e) => {
				// Deletes skip RLS and may carry only primary keys; ignore ones that name another user.
				const owner = (e.new as { user_id?: string })?.user_id ?? (e.old as { user_id?: string })?.user_id;
				if (!owner || owner === this.userId) this.refresh();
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

	/** Pass `id` to reference the course right away (e.g. its first item). */
	addCourses(inputs: { id?: string; code: string; name: string; color?: string }[]) {
		const rows = inputs.map((c, i) => ({
			...c,
			code: c.code.slice(0, 40), // the database's limits (imports can be longer than the form allows)
			name: c.name.slice(0, 200),
			id: c.id ?? crypto.randomUUID(),
			user_id: this.userId,
			color: c.color ?? PALETTE[(this.courses.length + i) % PALETTE.length],
			archived: false,
			created_at: new Date().toISOString()
		}));
		return this.save(
			() => (this.courses = [...this.courses, ...rows]),
			() => supabase.from('courses').insert(rows)
		);
	}

	/** Deleting a course also deletes its items and their logs (as the database does). */
	deleteCourse(id: string) {
		return this.save(
			() => {
				const gone = new Set(this.items.filter((i) => i.course_id === id).map((i) => i.id));
				this.courses = this.courses.filter((c) => c.id !== id);
				this.items = this.items.filter((i) => !gone.has(i.id));
				this.logs = this.logs.filter((l) => !gone.has(l.item_id));
				this.pins = this.pins.filter((p) => !gone.has(p.item_id));
				if (gone.has(this.study.item_id ?? '')) this.study.item_id = null;
			},
			() => supabase.from('courses').delete().eq('id', id)
		);
	}

	addItems(inputs: ItemInput[]) {
		const rows: Item[] = inputs.map((i) => ({
			...i,
			title: i.title.slice(0, 300), // the database's limits
			notes: i.notes?.slice(0, 10000) ?? null,
			id: i.id ?? crypto.randomUUID(),
			user_id: this.userId,
			done_at: null,
			created_at: new Date().toISOString()
		}));
		return this.save(
			() => (this.items = [...this.items, ...rows]),
			() => supabase.from('items').insert(rows)
		);
	}

	updateItem(id: string, patch: Partial<Item>) {
		return this.save(
			() => (this.items = this.items.map((i) => (i.id === id ? { ...i, ...patch } : i))),
			() => supabase.from('items').update(patch).eq('id', id)
		);
	}

	async signOut() {
		this.unsubscribe();
		await supabase.auth.signOut();
	}

	deleteItem(id: string) {
		return this.save(
			() => {
				this.items = this.items.filter((i) => i.id !== id);
				this.logs = this.logs.filter((l) => l.item_id !== id);
				this.pins = this.pins.filter((p) => p.item_id !== id);
				if (this.study.item_id === id) this.study.item_id = null;
			},
			() => supabase.from('items').delete().eq('id', id)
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
			item_id: itemId,
			date: to,
			minutes: Math.min(1440, (target?.minutes ?? 0) + minutes),
			created_at: new Date().toISOString()
		};
		return this.save(
			() =>
				(this.pins = [
					...this.pins.filter((p) => !(p.item_id === itemId && (p.date === to || (wasPinned && p.date === from)))),
					row
				]),
			async () => {
				if (wasPinned) {
					const r = await supabase.from('pins').delete().eq('item_id', itemId).eq('date', from);
					if (r.error) return r;
				}
				return supabase.from('pins').upsert(row);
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
				const c = await supabase.from('calendars').upsert(row);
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
			item_id: itemId,
			date,
			minutes,
			created_at: new Date().toISOString()
		};
		void this.save(
			() => (this.logs = [...this.logs, row]),
			() => supabase.from('logs').insert(row)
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

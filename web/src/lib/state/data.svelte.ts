import { plan as computePlan } from '../engine/index.js';
import { localDate } from '../date.js';
import { supabase, type Row } from '../supabase.js';
import { buildPlanInput } from './plan-input.js';

/** Assigned to new courses in order, so neighbours are easy to tell apart. */
const PALETTE = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#8b5cf6', '#ef4444', '#84cc16'];

type Item = Row<'items'>;
export type ItemInput = Pick<
	Item,
	'course_id' | 'kind' | 'title' | 'due_at' | 'est_minutes' | 'difficulty'
> & { notes?: string | null };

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
	today = $state(localDate());
	/** Message from the last failed save, for the UI to show. */
	error = $state('');

	/** Recomputed in WASM whenever any of the above changes. */
	plan = $derived(computePlan(buildPlanInput(this, this.today)));

	async load(userId = this.userId) {
		this.userId = userId;
		// ponytail: PostgREST caps a response at 1000 rows; page `logs` if one user ever reaches that.
		const res = await Promise.all([
			supabase.from('courses').select('*'),
			supabase.from('items').select('*'),
			supabase.from('logs').select('*'),
			supabase.from('availability').select('*'),
			supabase.from('day_overrides').select('*')
		]);
		const failed = res.find((r) => r.error);
		if (failed?.error) throw new Error(failed.error.message);
		[this.courses, this.items, this.logs, this.availability, this.overrides] = [
			res[0].data ?? [],
			res[1].data ?? [],
			res[2].data ?? [],
			res[3].data ?? [],
			res[4].data ?? []
		];
		this.today = localDate();
	}

	private async save(apply: () => void, send: () => PromiseLike<{ error: { message: string } | null }>) {
		this.error = '';
		apply();
		const { error } = await send();
		if (error) {
			this.error = error.message;
			await this.load();
		}
	}

	addCourses(inputs: { code: string; name: string; color?: string }[]) {
		const rows = inputs.map((c, i) => ({
			...c,
			id: crypto.randomUUID(),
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
			},
			() => supabase.from('courses').delete().eq('id', id)
		);
	}

	addItems(inputs: ItemInput[]) {
		const rows: Item[] = inputs.map((i) => ({
			...i,
			notes: i.notes ?? null,
			id: crypto.randomUUID(),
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

	deleteItem(id: string) {
		return this.save(
			() => {
				this.items = this.items.filter((i) => i.id !== id);
				this.logs = this.logs.filter((l) => l.item_id !== id);
			},
			() => supabase.from('items').delete().eq('id', id)
		);
	}

	/** Record study time on an item; the plan shrinks by that much. */
	logWork(itemId: string, minutes: number, date = this.today) {
		const row: Row<'logs'> = {
			id: crypto.randomUUID(),
			user_id: this.userId,
			item_id: itemId,
			date,
			minutes,
			created_at: new Date().toISOString()
		};
		return this.save(
			() => (this.logs = [...this.logs, row]),
			() => supabase.from('logs').insert(row)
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

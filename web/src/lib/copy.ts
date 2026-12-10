import { idbStore } from './idb.js';

const run = idbStore('gyat-copy', 'copy');

/**
 * The server's last answer, kept in this browser so the next visit shows it at once (see `AppData.start`): one
 * entry per table, under [user, its place in `fetch`'s list], so a live-sync refresh rewrites only what changed.
 * Rows are kept as the server sent them: with encryption on, their text stays sealed.
 */
export const copy = {
	/** Every table of this user's copy, in `fetch`'s order, or nothing if any is missing. */
	async get(userId: string, tables: number): Promise<unknown[] | undefined> {
		const all = await run<unknown[]>('readonly', (s) => s.getAll(IDBKeyRange.bound([userId, 0], [userId, tables - 1])));
		return all?.length === tables ? all : undefined;
	},
	put(userId: string, tables: [number, unknown][]) {
		return run('readwrite', (s) => tables.map(([i, q]) => s.put(q, [userId, i])).at(-1)!);
	},
	/** On sign-out, or a visit with no session: every account's copy goes. */
	clear: () => run('readwrite', (s) => s.clear())
};

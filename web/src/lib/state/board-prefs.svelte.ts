import { DEFAULT_LOCKS, SORTS, type Lockable, type Sort } from '../board.js';

/** Board preferences kept on this device (not synced): card density, sort, lanes, whether the side panel stays open, and the new-ticket locks. */
type Prefs = { detailed: boolean; sort: Sort; lanes: boolean; another: boolean; pinned: boolean; locks: Lockable[] };

const DEFAULTS: Prefs = { detailed: false, sort: 'priority', lanes: false, another: false, pinned: false, locks: DEFAULT_LOCKS };

function read(): Prefs {
	try {
		const p = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('board') ?? '{}') };
		return { ...p, sort: SORTS.includes(p.sort) ? p.sort : 'priority' };
	} catch {
		return { ...DEFAULTS }; // no storage, or nothing saved yet
	}
}

export const board = $state<Prefs>(read());

export function saveBoard(patch: Partial<Prefs>) {
	Object.assign(board, patch);
	try {
		localStorage.setItem('board', JSON.stringify(board));
	} catch {
		// private window: the choices just don't survive a reload
	}
}

import { m } from '../paraglide/messages.js';
import { data } from './data.svelte.js';
import { act } from './ui.svelte.js';

/** Archive items or projects (or restore them), with one Undo in the toast and on Ctrl+Z for all of them. */
export function archive(ids: string | string[], on = true) {
	const all = typeof ids === 'string' ? [ids] : ids;
	const name = all.map((id) => data.projectById.get(id)?.code ?? data.ticketById.get(id)?.title ?? '').join(', ');
	const go = (v: boolean) => Promise.all(all.map((id) => data.setArchived(id, v)));
	void go(on);
	act(on ? m.archive_done({ name }) : m.archive_restored({ name }), { undo: () => go(!on), redo: () => go(on) });
}

import { m } from '../paraglide/messages.js';
import { data } from './data.svelte.js';
import { act } from './ui.svelte.js';

/** Archive an item or a project (or restore it), with an Undo in the toast and on Ctrl+Z. */
export function archive(id: string, on = true) {
	const name = data.projectById.get(id)?.code ?? data.ticketById.get(id)?.title ?? '';
	const go = (v: boolean) => data.setArchived(id, v);
	void go(on);
	act(on ? m.archive_done({ name }) : m.archive_restored({ name }), { undo: () => go(!on), redo: () => go(on) });
}

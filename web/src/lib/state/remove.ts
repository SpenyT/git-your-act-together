import { m } from '../paraglide/messages.js';
import { getLocale } from '../i18n.js';
import { fmtMinutes } from '../date.js';
import { labelName } from '../labels.js';
import type { Roots } from '../removal.js';
import { data } from './data.svelte.js';
import { act, ui } from './ui.svelte.js';

/**
 * Ask before deleting items, projects or labels, saying what else goes with them (sub-projects, items, logged
 * time). On yes it all goes at once, as one step Ctrl+Z (or the toast's Undo) puts back.
 */
export function askRemove(roots: Roots) {
	const r = data.removalOf(roots);
	const top = r.projects[0]?.code ?? r.items[0]?.title ?? (r.labels[0] ? labelName(r.labels[0]) : '');
	if (!top) return;
	// what goes besides the thing asked for
	const extra: string[] = [];
	const subs = r.projects.length - r.roots.projects.length;
	const inside = r.items.length - r.roots.items.length;
	if (subs) extra.push(m.del_subprojects({ count: subs }));
	if (inside) extra.push(m.set_item_count({ count: inside }));
	if (r.loggedMinutes) extra.push(m.del_logged({ time: fmtMinutes(r.loggedMinutes) }));
	const body = [
		...(r.labels.length ? [m.del_label()] : []),
		...(extra.length ? [m.del_also({ what: new Intl.ListFormat(getLocale(), { type: 'conjunction' }).format(extra) })] : []),
		m.del_undo()
	];
	ui.confirm = {
		title: m.del_title({ name: top }),
		body,
		ok: m.common_delete(),
		run: () => {
			void data.remove(r);
			act(m.item_deleted_toast({ title: top }), { undo: () => data.restore(r), redo: () => data.remove(r) });
		}
	};
}

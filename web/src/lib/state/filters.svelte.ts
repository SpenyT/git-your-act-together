import { goto } from '$app/navigation';
import { page } from '$app/state';
import type { Plan } from '../engine/index.js';
import { memo } from '../memo.js';
import { data } from './data.svelte.js';

const scoped = memo((plan: Plan) => scopePlan(plan, (id) => data.itemById.get(id)?.project_id));
/**
 * The plan with only the visible projects' work in it (day capacity unchanged), for filtered views: made once per
 * plan and filter, and shared by every card and page that shows it.
 */
export const visiblePlan = (): Plan => scoped([data.plan, filters.ids, data.itemById], data.plan);

function scopePlan(plan: Plan, projectOf: (itemId: string) => string | null | undefined): Plan {
	if (!filters.ids.length) return plan;
	return {
		...plan,
		days: plan.days.map((d) => {
			const chunks = d.chunks.filter((c) => filters.visible(projectOf(c.item_id)));
			return { ...d, chunks, used: chunks.reduce((s, c) => s + c.minutes, 0) };
		}),
		overloaded: plan.overloaded.filter((o) => filters.visible(projectOf(o.item_id)))
	};
}

let parsed: { c: string; ids: string[] } = { c: '', ids: [] };

/** Project filter kept in the URL (?c=id,id), so a filtered view survives reloads and can be bookmarked. */
export const filters = {
	get ids(): string[] {
		// asked once per ticket by every filtered view: parsed again only when the URL's filter changes
		const c = page.url.searchParams.get('c') ?? '';
		if (c !== parsed.c) parsed = { c, ids: c.split(',').filter(Boolean) };
		return parsed.ids;
	},
	/** Shown when no filter is set, or when the project or one it sits in is picked. */
	visible(projectId: string | null | undefined): boolean {
		const ids = this.ids;
		if (!ids.length) return true;
		for (let p = projectId, n = 0; p && n < 4; p = data.projectById.get(p)?.parent_id, n++) if (ids.includes(p)) return true;
		return false;
	},
	toggle(projectId: string) {
		const ids = this.ids;
		this.set(ids.includes(projectId) ? ids.filter((i) => i !== projectId) : [...ids, projectId]);
	},
	set(ids: string[]) {
		const url = new URL(page.url.href);
		if (ids.length) url.searchParams.set('c', ids.join(','));
		else url.searchParams.delete('c');
		// reset: false keeps scroll position and focus on the chip that was pressed
		goto(url, { replace: true, reset: false });
	}
};

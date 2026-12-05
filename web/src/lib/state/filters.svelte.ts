import { goto } from '$app/navigation';
import { page } from '$app/state';
import type { Plan } from '../engine/index.js';

/** The plan with only the visible courses' work in it (day capacity unchanged), for filtered views. */
export function scopePlan(plan: Plan, courseOf: (itemId: string) => string | null | undefined): Plan {
	if (!filters.ids.length) return plan;
	return {
		...plan,
		days: plan.days.map((d) => {
			const chunks = d.chunks.filter((c) => filters.visible(courseOf(c.item_id)));
			return { ...d, chunks, used: chunks.reduce((s, c) => s + c.minutes, 0) };
		}),
		overloaded: plan.overloaded.filter((o) => filters.visible(courseOf(o.item_id)))
	};
}

/** Course filter kept in the URL (?c=id,id), so a filtered view survives reloads and can be bookmarked. */
export const filters = {
	get ids(): string[] {
		return page.url.searchParams.get('c')?.split(',').filter(Boolean) ?? [];
	},
	visible(courseId: string | null | undefined): boolean {
		const ids = this.ids;
		return !ids.length || (!!courseId && ids.includes(courseId));
	},
	toggle(courseId: string) {
		const ids = this.ids;
		this.set(ids.includes(courseId) ? ids.filter((i) => i !== courseId) : [...ids, courseId]);
	},
	set(ids: string[]) {
		const url = new URL(page.url.href);
		if (ids.length) url.searchParams.set('c', ids.join(','));
		else url.searchParams.delete('c');
		// reset: false keeps scroll position and focus on the chip that was pressed
		goto(url, { replace: true, reset: false });
	}
};

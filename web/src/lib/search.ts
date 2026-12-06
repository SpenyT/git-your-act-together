/** Lowercase with accents removed, so "echeance" finds "Échéance". */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The words of a query, folded; none when it is blank. */
export const words = (query: string) => fold(query).split(/\s+/).filter(Boolean);

/**
 * Does the folded `haystack` contain every word of the query? An empty query matches everything.
 * `haystack` must already be folded (build it once, not on every keystroke).
 */
export function matches(query: string, haystack: string): boolean {
	return words(query).every((w) => haystack.includes(w));
}

export type Group = 'items' | 'projects' | 'pages' | 'settings' | 'actions';

/** Result groups, in the order they are shown. */
export const GROUPS: Group[] = ['items', 'projects', 'pages', 'settings', 'actions'];

/** One thing the app-wide search can open. `hay` is everything it can be found by, already folded. */
export interface Entry {
	group: Group;
	id: string;
	title: string;
	/** Faint words next to the title: the project and date of an item. */
	hint?: string;
	hay: string;
	/** Breaks ties: open work before finished, sooner deadlines first. Higher is better. */
	weight: number;
}

/** 3: the title starts with the query; 2: a word of the title does; 1: it is somewhere in what it can be found by. */
function score(ws: string[], title: string): number {
	if (title.startsWith(ws[0])) return 3;
	if (ws.every((w) => title.split(/[\s›/-]+/).some((t) => t.startsWith(w)))) return 2;
	return 1;
}

/**
 * The best matches for a query, grouped and capped. With nothing typed it offers pages and actions,
 * since there is nothing to rank items by. `titles` holds each entry's folded title (build once).
 */
export function rank(entries: Entry[], titles: Map<Entry, string>, query: string, per = 8): { group: Group; entries: Entry[] }[] {
	const ws = words(query);
	const out: { group: Group; entries: Entry[] }[] = [];
	for (const group of GROUPS) {
		if (!ws.length && group !== 'pages' && group !== 'actions') continue;
		const hits = entries
			.filter((e) => e.group === group && ws.every((w) => e.hay.includes(w)))
			.map((e) => ({ e, s: ws.length ? score(ws, titles.get(e) ?? '') : 0 }))
			.sort((a, b) => b.s - a.s || b.e.weight - a.e.weight || (ws.length ? a.e.title.localeCompare(b.e.title) : 0))
			.slice(0, per)
			.map((x) => x.e);
		if (hits.length) out.push({ group, entries: hits });
	}
	return out;
}

/** Folded titles for `rank`, computed once per index. */
export const titlesOf = (entries: Entry[]) => new Map(entries.map((e) => [e, fold(e.title)] as const));

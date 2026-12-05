// The commit line, page side. The parsing and the "what's wrong" checks live in the Rust engine
// (engine/src/commit.rs); this builds what the engine needs to know about the student's data,
// and turns its diagnostics into translated sentences and underline segments.
import { BUILTIN, type CommitContextInput, type CommitDiag } from './engine/index.js';
import { getLocale } from './i18n.js';
import { kindLabel } from './labels.js';
import { m } from './paraglide/messages.js';
import { localDate } from './date.js';
import { fold } from './search.js';
import type { Item, Row } from './supabase.js';

const unique = (xs: string[]) => [...new Set(xs)];

/** Weekday, month, "tomorrow" and kind words in the app's language and English. */
export function commitNames(): CommitContextInput['names'] {
	const langs = unique([getLocale(), 'en']);
	const names = (d: Date, o: Intl.DateTimeFormatOptions) => unique(langs.map((l) => fold(d.toLocaleDateString(l, o))));
	return {
		// 2026-11-29 is a Sunday
		weekdays: Array.from({ length: 7 }, (_, wd) => names(new Date(2026, 10, 29 + wd), { weekday: 'long' })),
		months: Array.from({ length: 12 }, (_, mo) => names(new Date(2026, mo, 1), { month: 'long' })),
		relative: { today: 0, tomorrow: 1, tmrw: 1, [fold(m.date_today())]: 0, [fold(m.date_tomorrow())]: 1 },
		kinds: Object.fromEntries(BUILTIN.map((k) => [k, unique([k, fold(kindLabel(k))])]))
	};
}

interface Source {
	today: string;
	projects: Row<'projects'>[];
	branches: Row<'branches'>[];
	items: Item[];
	deps: Row<'item_deps'>[];
	/** Newest first. */
	commits: Row<'commits'>[];
	/** What an item is (its first built-in label), so a sub-item line can say it. */
	kindOf(id: string): string | null;
}

/** Everything the engine needs to read a line against this student's projects, items and HEAD. */
export function buildContext(d: Source, head: { project: string | null; branch: string | null }): CommitContextInput {
	// the oldest commit naming an item is the one that created it
	const hash = new Map<string, string>();
	for (const c of d.commits) if (c.item_id) hash.set(c.item_id, c.hash);
	const projectIds = new Set(d.projects.map((c) => c.id));
	return {
		today: d.today,
		head: { project: head.project && projectIds.has(head.project) ? head.project : null, branch: head.branch },
		projects: d.projects.map((c) => ({ id: c.id, code: c.code })),
		branches: d.branches.map((b) => ({ id: b.id, project_id: b.project_id, name: b.name })),
		// (a ticket with no project has nothing for a commit to name it by)
		items: d.items.flatMap((i) => i.project_id ? [{
			id: i.id,
			title: i.title,
			project_id: i.project_id,
			parent_id: i.parent_id,
			branch_id: i.branch_id,
			due: localDate(i.due_at),
			kind: d.kindOf(i.id) ?? '',
			hash: hash.get(i.id) ?? '',
			done: !!i.done_at
		}] : []),
		deps: d.deps.map((x) => [x.item_id, x.depends_on]),
		names: commitNames()
	};
}

const sentences = m as unknown as Record<string, ((args: Record<string, string>) => string) | undefined>;

/** A diagnostic as a sentence in the app's language: `lint_<code>`, or `lint_<code>_sug` when there's a suggestion. */
export function lintMessage(d: Pick<CommitDiag, 'code' | 'args'>): string {
	const key = d.code === 'bad_date' && !d.args.text ? 'lint_bad_date_none' : `lint_${d.code}`;
	const write = (d.args.suggestion ? sentences[`${key}_sug`] : undefined) ?? sentences[key];
	return write?.(d.args) ?? d.code;
}

export interface Segment {
	text: string;
	level: 'error' | 'warning' | null;
}

/** The typed line cut into runs to underline: the worst diagnostic wins where spans overlap. Hints aren't underlined. */
export function segments(text: string, diags: Pick<CommitDiag, 'level' | 'start' | 'end'>[]): Segment[] {
	const rank = { hint: 0, warning: 1, error: 2 } as const;
	const worst: number[] = Array(text.length).fill(-1);
	for (const d of diags) {
		if (d.level === 'hint') continue;
		for (let i = Math.max(0, d.start); i < Math.min(text.length, d.end); i++) worst[i] = Math.max(worst[i], rank[d.level]);
	}
	const out: Segment[] = [];
	for (let i = 0; i < text.length; i++) {
		const level = worst[i] < 0 ? null : worst[i] === 2 ? 'error' : 'warning';
		const last = out.at(-1);
		if (last && last.level === level) last.text += text[i];
		else out.push({ text: text[i], level });
	}
	return out;
}
